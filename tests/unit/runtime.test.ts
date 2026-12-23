import { describe, expect, it, vi } from "vitest";
import type { Tool } from "@modelcontextprotocol/sdk/types.js";
import { ReaderError } from "../../src/errors.js";
import { assertNoCollisions, callReaderTool } from "../../src/server/runtime.js";
import type { ReaderTool } from "../../src/tools/reader.js";
import type { ReaCatalog } from "../../src/rea/client.js";

const readerTool = (overrides: Partial<ReaderTool> = {}): ReaderTool => ({
  name: "nexrea_summary",
  title: "Summary",
  description: "Summary",
  inputSchema: { type: "object", properties: {} },
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  handler: async () => ({ ok: true }),
  ...overrides,
});

const catalog = (toolNames: string[]): ReaCatalog => ({
  server: { name: "rea", version: "7.1.0" },
  tools: toolNames.map(
    (name): Tool => ({
      name,
      description: name,
      inputSchema: { type: "object", properties: {} },
    }),
  ),
  tool_count: toolNames.length,
  schema_fingerprints: {},
});

const context = () => ({
  signal: new AbortController().signal,
  sendNotification: vi.fn(async () => undefined),
});

describe("assertNoCollisions", () => {
  it("permits disjoint namespaces and rejects exact collisions", () => {
    expect(() =>
      assertNoCollisions(catalog(["inspect_android_package"]), [readerTool()]),
    ).not.toThrow();
    expect(() =>
      assertNoCollisions(catalog(["nexrea_summary"]), [readerTool()]),
    ).toThrowError(ReaderError);
    try {
      assertNoCollisions(catalog(["nexrea_summary", "x"]), [readerTool()]);
    } catch (error) {
      expect((error as ReaderError).code).toBe("TOOL_NAME_COLLISION");
      expect((error as ReaderError).details.collisions).toEqual(["nexrea_summary"]);
    }
  });

  it("reports every collision rather than the first one", () => {
    try {
      assertNoCollisions(
        catalog(["nexrea_summary", "nexrea_components", "inspect_android_package"]),
        [readerTool(), readerTool({ name: "nexrea_components" })],
      );
    } catch (error) {
      expect((error as ReaderError).details.collisions).toEqual([
        "nexrea_summary",
        "nexrea_components",
      ]);
    }
  });
});

describe("callReaderTool", () => {
  it("returns structured and text content for a bounded result", async () => {
    const result = await callReaderTool(
      readerTool({ handler: async () => ({ analysis_id: "nexrea_x", items: [1, 2] }) }),
      {},
      context(),
      24_000,
    );
    expect(result.isError).toBeUndefined();
    expect(result.structuredContent).toEqual({ analysis_id: "nexrea_x", items: [1, 2] });
    expect(result.content[0]).toMatchObject({ type: "text" });
    expect(JSON.parse((result.content[0] as { text: string }).text)).toEqual({
      analysis_id: "nexrea_x",
      items: [1, 2],
    });
  });

  it("bounds oversized results while preserving scalar identity fields", async () => {
    const result = await callReaderTool(
      readerTool({
        handler: async () => ({
          analysis_id: "nexrea_keep",
          huge: "x".repeat(20_000),
          rows: Array.from({ length: 500 }, (_, index) => ({ index, value: "y".repeat(100) })),
        }),
      }),
      {},
      context(),
      2_000,
    );
    const structured = result.structuredContent as Record<string, unknown>;
    expect(structured.analysis_id).toBe("nexrea_keep");
    expect(structured._output_bounded).toMatchObject({ max_chars: 2_000 });
    expect((result.content[0] as { text: string }).text.length).toBeLessThanOrEqual(2_000);
  });

  it("maps ReaderError failures into stable structured errors", async () => {
    const result = await callReaderTool(
      readerTool({
        handler: async () => {
          throw new ReaderError("REA_PROVIDER_UNAVAILABLE", "JADX missing.", {
            remediation: "Set REA_JADX_MCP_JAR.",
            retryable: false,
          });
        },
      }),
      {},
      context(),
      24_000,
    );
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({
      error: {
        code: "REA_PROVIDER_UNAVAILABLE",
        message: "JADX missing.",
        retryable: false,
        remediation: { action: "Set REA_JADX_MCP_JAR." },
      },
    });
  });

  it("maps unexpected failures to INTERNAL_ERROR without leaking a stack", async () => {
    const result = await callReaderTool(
      readerTool({
        handler: async () => {
          throw new Error("boom");
        },
      }),
      {},
      context(),
      24_000,
    );
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({
      error: { code: "INTERNAL_ERROR", message: "boom" },
    });
    expect(JSON.stringify(result.structuredContent)).not.toContain("at ");
  });

  it("forwards progress only when a token is present", async () => {
    const handler = async (
      _args: unknown,
      toolContext: { onProgress?: (update: { progress: number; total?: number; message?: string }) => void },
    ) => {
      toolContext.onProgress?.({ progress: 1, total: 2, message: "step" });
      return { ok: true };
    };
    const withToken = context();
    await callReaderTool(
      readerTool({ handler }),
      {},
      { ...withToken, _meta: { progressToken: "token-1" } },
      24_000,
    );
    await Promise.resolve();
    expect(withToken.sendNotification).toHaveBeenCalledWith({
      method: "notifications/progress",
      params: { progressToken: "token-1", progress: 1, total: 2, message: "step" },
    });

    const withoutToken = context();
    await callReaderTool(readerTool({ handler }), {}, withoutToken, 24_000);
    await Promise.resolve();
    expect(withoutToken.sendNotification).not.toHaveBeenCalled();
  });

  it("reports omitted top-level keys when bounding a large response", async () => {
    const payload = {
      analysis_id: "nexrea_0123456789abcdef0123456789abcdef",
      big_text: "x".repeat(40_000),
      small: "ok",
    };
    const result = await callReaderTool(
      readerTool({ handler: async () => payload }),
      {},
      context(),
      2_000,
    );
    const bounded = result.structuredContent as Record<string, unknown>;
    const meta = bounded._output_bounded as Record<string, unknown>;
    expect(bounded.analysis_id).toBe(payload.analysis_id);
    expect(meta.omitted_keys).toContain("big_text");
    expect(bounded.big_text).toBeUndefined();
  });
});
