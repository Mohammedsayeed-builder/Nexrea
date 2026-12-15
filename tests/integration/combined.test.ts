import { rm } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { McpError } from "@modelcontextprotocol/sdk/types.js";
import {
  API_DEMOS_APK,
  API_DEMOS_SHA256,
  assertFixturesPresent,
  connectCombined,
  connectReader,
  connectRea,
  listAllTools,
  serverEnv,
  temporaryDirectory,
} from "./helpers.js";

let combined: Client;
let direct: Client;
let reader: Client;
let root: string;
let combinedTools: Awaited<ReturnType<typeof listAllTools>>;
let directTools: Awaited<ReturnType<typeof listAllTools>>;

beforeAll(async () => {
  assertFixturesPresent();
  root = await temporaryDirectory("reaforge-int-combined");
  const env = serverEnv({
    stateDir: join(root, "state"),
    reportsDir: join(root, "reports"),
  });
  direct = await connectRea(process.execPath, env);
  combined = await connectCombined(process.execPath, env);
  reader = await connectReader(process.execPath, env);
  directTools = await listAllTools(direct);
  combinedTools = await listAllTools(combined);
}, 600_000);

afterAll(async () => {
  await Promise.allSettled([
    combined?.close(),
    direct?.close(),
    reader?.close(),
  ]);
  if (root !== undefined) await rm(root, { recursive: true, force: true });
});

describe("transparent combined MCP (real REA)", () => {
  it("advertises every upstream tool unchanged plus the reader namespace", () => {
    expect(directTools).toHaveLength(285);
    expect(combinedTools).toHaveLength(302);
    const upstream = combinedTools.slice(0, directTools.length);
    expect(combinedTools.map((tool) => tool.name)).toEqual([
      ...directTools.map((tool) => tool.name),
      ...combinedTools
        .slice(directTools.length)
        .map((tool) => tool.name),
    ]);
    for (let index = 0; index < directTools.length; index += 1) {
      expect(upstream[index]).toEqual(directTools[index]);
    }
    const names = combinedTools.map((tool) => tool.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names.filter((name) => name.startsWith("reaforge_"))).toHaveLength(17);
    expect(combinedTools.every((tool) => tool.inputSchema.type === "object")).toBe(true);
  });

  it("preserves a deterministic upstream result byte-for-byte", async () => {
    const [fromDirect, fromCombined] = await Promise.all([
      direct.callTool(
        { name: "inspect_apktool_client", arguments: {} },
        undefined,
        { timeout: 180_000 },
      ),
      combined.callTool(
        { name: "inspect_apktool_client", arguments: {} },
        undefined,
        { timeout: 180_000 },
      ),
    ]);
    expect(fromCombined).toEqual(fromDirect);
    expect(fromCombined.isError).toBeUndefined();
    expect(fromCombined._meta).toMatchObject({
      provenance: { untrusted_content: true },
    });
    const structured = fromCombined.structuredContent as Record<string, unknown>;
    expect(structured).toMatchObject({
      provider: { id: "apktool", name: "Apktool", version: "3.0.3" },
      operation: "inspect_apktool_client",
    });
  }, 300_000);

  it("preserves a structured upstream failure byte-for-byte", async () => {
    const [fromDirect, fromCombined] = await Promise.all([
      direct.callTool(
        { name: "inspect_android_package", arguments: { path: "definitely-missing.apk" } },
        undefined,
        { timeout: 180_000 },
      ),
      combined.callTool(
        { name: "inspect_android_package", arguments: { path: "definitely-missing.apk" } },
        undefined,
        { timeout: 180_000 },
      ),
    ]);
    expect(fromDirect.isError).toBe(true);
    expect(fromCombined).toEqual(fromDirect);
    const text = (fromCombined.content[0] as { text: string }).text;
    expect(JSON.parse(text)).toMatchObject({
      error: { code: "target_unavailable", category: "unavailable" },
    });
  }, 300_000);

  it("preserves protocol errors with the same code and message", async () => {
    const capture = async (call: () => Promise<unknown>): Promise<{
      code: number | undefined;
      message: string;
      data: unknown;
    }> => {
      try {
        await call();
        throw new Error("expected the call to fail");
      } catch (error) {
        if (!(error instanceof McpError)) throw error;
        return { code: error.code, message: error.message, data: error.data };
      }
    };
    const directError = await capture(() =>
      direct.callTool(
        { name: "not_a_real_rea_tool", arguments: {} },
        undefined,
        { timeout: 60_000 },
      ),
    );
    const combinedError = await capture(() =>
      combined.callTool(
        { name: "not_a_real_rea_tool", arguments: {} },
        undefined,
        { timeout: 60_000 },
      ),
    );
    expect(combinedError).toEqual(directError);
    expect(combinedError.code).toBe(-32602);
    expect(combinedError.message).toMatch(/not advertised by this REA server/u);
    expect(combinedError.message.match(/MCP error -32602:/gu)).toHaveLength(1);
  }, 120_000);

  it("serves reader capabilities through the combined catalog", async () => {
    const result = await combined.callTool(
      { name: "reaforge_capabilities", arguments: {} },
      undefined,
      { timeout: 180_000 },
    );
    expect(result.isError).toBeUndefined();
    expect(result.structuredContent).toMatchObject({
      connected: true,
      server: { name: "rea", version: "7.1.0" },
      tool_count: 285,
      compatibility: { status: "compatible" },
      reader: { name: "REAforge", static_only: true },
    });
  }, 300_000);

  it("returns reader failures as structured results, not protocol crashes", async () => {
    const result = await combined.callTool(
      { name: "reaforge_analyze", arguments: { path: "relative.apk" } },
      undefined,
      { timeout: 60_000 },
    );
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({
      error: {
        code: "APK_INPUT_REJECTED",
        retryable: false,
      },
    });
    const missing = await combined.callTool(
      {
        name: "reaforge_summary",
        arguments: { analysis_id: `reaforge_${"0".repeat(32)}` },
      },
      undefined,
      { timeout: 60_000 },
    );
    expect(missing.isError).toBe(true);
    expect(missing.structuredContent).toMatchObject({
      error: { code: "READER_ANALYSIS_NOT_FOUND" },
    });
    const invalid = await combined.callTool(
      { name: "reaforge_summary", arguments: { analysis_id: "reaforge_short" } },
      undefined,
      { timeout: 60_000 },
    );
    expect(invalid.isError).toBe(true);
    expect(invalid.structuredContent).toMatchObject({
      error: { code: "INVALID_INPUT" },
    });
  }, 120_000);

  it("analyzes an APK through the combined server and reports it through the reader server", async () => {
    const analyzed = await combined.callTool(
      {
        name: "reaforge_analyze",
        arguments: {
          path: API_DEMOS_APK,
          profile: "quick",
          include_resources: false,
          include_native: false,
          include_flutter: false,
          include_graph: false,
          max_inspected_classes: 0,
          max_inspected_methods: 0,
          max_components: 100,
        },
      },
      undefined,
      { timeout: 1_200_000 },
    );
    expect(analyzed.isError).toBeUndefined();
    const payload = analyzed.structuredContent as Record<string, unknown>;
    expect(payload.status).toMatch(/complete|partial/u);
    const analysisId = payload.analysis_id as string;
    expect(analysisId).toMatch(/^reaforge_[0-9a-f]{32}$/u);
    expect((payload.summary as Record<string, unknown>).target).toMatchObject({
      sha256: API_DEMOS_SHA256,
      digest_matches: true,
    });

    const summary = await reader.callTool(
      { name: "reaforge_summary", arguments: { analysis_id: analysisId } },
      undefined,
      { timeout: 60_000 },
    );
    expect(summary.isError).toBeUndefined();
    expect(summary.structuredContent).toMatchObject({
      analysis_id: analysisId,
      target: { sha256: API_DEMOS_SHA256 },
      rea: { server_name: "rea", server_version: "7.1.0" },
    });
  }, 1_300_000);
});
