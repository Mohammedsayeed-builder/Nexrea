import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { McpError } from "@modelcontextprotocol/sdk/types.js";
import {
  API_DEMOS_APK,
  assertFixturesPresent,
  connectReader,
  delay,
  serverEnv,
  temporaryDirectory,
} from "./helpers.js";

let root: string;
let client: Client;
const clients: Client[] = [];

beforeAll(async () => {
  assertFixturesPresent();
  root = await temporaryDirectory("reaforge-int-errors");
  client = await connectReader(
    process.execPath,
    serverEnv({
      stateDir: join(root, "state"),
      reportsDir: join(root, "reports"),
    }),
  );
  clients.push(client);
});

afterAll(async () => {
  await Promise.allSettled(clients.map((item) => item.close()));
  if (root !== undefined) await rm(root, { recursive: true, force: true });
});

const analyze = (args: Record<string, unknown>, timeout = 300_000) =>
  client.callTool({ name: "reaforge_analyze", arguments: args }, undefined, { timeout });

describe("reader error paths (real server)", () => {
  it("rejects relative, non-APK, non-ZIP and missing targets before analysis", async () => {
    const relative = await analyze({ path: "relative.apk" });
    expect(relative.isError).toBe(true);
    expect(relative.structuredContent).toMatchObject({
      error: { code: "APK_INPUT_REJECTED", retryable: false },
    });

    const zip = join(root, "not-an-apk.zip");
    await writeFile(zip, Buffer.from([0x50, 0x4b, 0x03, 0x04]));
    const extension = await analyze({ path: zip });
    expect(extension.isError).toBe(true);
    expect(extension.structuredContent).toMatchObject({
      error: { code: "APK_INPUT_REJECTED" },
    });

    const text = join(root, "fake.apk");
    await writeFile(text, "this is not a zip archive");
    const content = await analyze({ path: text });
    expect(content.isError).toBe(true);
    const error = (content.structuredContent as Record<string, unknown>).error as Record<
      string,
      unknown
    >;
    expect(error.code).toBe("APK_INPUT_REJECTED");
    expect(error.message).toMatch(/ZIP/u);

    const missing = await analyze({ path: join(root, "missing.apk") });
    expect(missing.isError).toBe(true);
    expect(missing.structuredContent).toMatchObject({
      error: { code: "APK_INPUT_REJECTED" },
    });

    const listed = await client.callTool(
      { name: "reaforge_list_analyses", arguments: {} },
      undefined,
      { timeout: 60_000 },
    );
    expect(listed.structuredContent).toMatchObject({ count: 0 });
  }, 300_000);

  it("rejects invalid analysis ids and unknown tool names without internal errors", async () => {
    const invalid = await client.callTool(
      { name: "reaforge_summary", arguments: { analysis_id: "reaforge_short" } },
      undefined,
      { timeout: 60_000 },
    );
    expect(invalid.isError).toBe(true);
    expect(invalid.structuredContent).toMatchObject({
      error: { code: "INVALID_INPUT", retryable: false },
    });

    const unknownAnalysis = await client.callTool(
      {
        name: "reaforge_components",
        arguments: { analysis_id: `reaforge_${"f".repeat(32)}` },
      },
      undefined,
      { timeout: 60_000 },
    );
    expect(unknownAnalysis.isError).toBe(true);
    expect(unknownAnalysis.structuredContent).toMatchObject({
      error: { code: "READER_ANALYSIS_NOT_FOUND" },
    });

    try {
      await client.callTool(
        { name: "reaforge_does_not_exist", arguments: {} },
        undefined,
        { timeout: 60_000 },
      );
      throw new Error("expected an unknown-tool protocol error");
    } catch (error) {
      expect(error).toBeInstanceOf(McpError);
      expect((error as McpError).code).toBe(-32602);
      expect((error as McpError).message).toMatch(/Unknown reader tool/u);
    }
  }, 120_000);

  it("fails closed with REA_PROVIDER_UNAVAILABLE when JADX is missing", async () => {
    const missingJadx = await connectReader(
      process.execPath,
      serverEnv({
        stateDir: join(root, "state-missing-jadx"),
        reportsDir: join(root, "reports-missing-jadx"),
        overrides: { REA_JADX_MCP_JAR: join(root, "does-not-exist.jar") },
      }),
    );
    clients.push(missingJadx);
    try {
      const result = await missingJadx.callTool(
        {
          name: "reaforge_analyze",
          arguments: {
            path: API_DEMOS_APK,
            include_resources: false,
            include_native: false,
            include_signature: false,
            include_flutter: false,
            include_graph: false,
            max_inspected_classes: 0,
            max_inspected_methods: 0,
          },
        },
        undefined,
        { timeout: 300_000 },
      );
      expect(result.isError).toBe(true);
      const error = (result.structuredContent as Record<string, unknown>).error as Record<
        string,
        unknown
      >;
      expect(error.code).toBe("REA_PROVIDER_UNAVAILABLE");
      expect(error.details).toMatchObject({
        upstream_code: "capability_unavailable",
        upstream_category: "unsupported_provider",
        tool: "inspect_android_package",
      });
      expect(error.remediation).toMatchObject({ action: expect.stringMatching(/jadx/u) });

      const listed = await missingJadx.callTool(
        { name: "reaforge_list_analyses", arguments: {} },
        undefined,
        { timeout: 60_000 },
      );
      const analyses = (listed.structuredContent as Record<string, unknown>)
        .analyses as Record<string, unknown>[];
      expect(analyses).toHaveLength(1);
      expect(analyses[0]).toMatchObject({
        status: "failed",
        target: { sha256: expect.stringMatching(/^[0-9a-f]{64}$/u) },
      });
    } finally {
      await missingJadx.close();
    }
  }, 600_000);

  it("forwards progress and honours cancellation during a real analysis", async () => {
    const controller = new AbortController();
    const updates: { progress: number; total?: number; message?: string }[] = [];
    let aborted = false;
    const call = client.callTool(
      {
        name: "reaforge_analyze",
        arguments: {
          path: API_DEMOS_APK,
          include_resources: false,
          include_native: false,
          include_signature: false,
          include_flutter: false,
          include_graph: false,
          max_inspected_classes: 0,
          max_inspected_methods: 0,
        },
      },
      undefined,
      {
        timeout: 600_000,
        signal: controller.signal,
        onprogress: (update) => {
          updates.push(update);
          if (
            !aborted &&
            update.message !== undefined &&
            update.message.includes("Inspect package")
          ) {
            aborted = true;
            controller.abort();
          }
        },
      },
    );
    let failure: unknown = null;
    try {
      await call;
    } catch (error) {
      failure = error;
    }
    expect(failure).not.toBeNull();
    if (failure instanceof McpError) {
      expect([-32000, -32001, -32603]).toContain(failure.code);
    } else {
      expect((failure as { name?: string }).name ?? "").toMatch(/Abort/u);
    }
    expect(aborted).toBe(true);
    expect(updates.length).toBeGreaterThanOrEqual(2);
    expect(updates.some((update) => update.message === "Inspect package, SDKs, permissions and manifest projection")).toBe(true);
    for (const update of updates) {
      expect(update.progress).toBeGreaterThanOrEqual(0);
      if (update.total !== undefined) expect(update.total).toBeGreaterThan(0);
    }

    let cancelled: Record<string, unknown> | null = null;
    for (let attempt = 0; attempt < 240 && cancelled === null; attempt += 1) {
      await delay(500);
      const listed = await client.callTool(
        { name: "reaforge_list_analyses", arguments: {} },
        undefined,
        { timeout: 60_000 },
      );
      const analyses = (listed.structuredContent as Record<string, unknown>)
        .analyses as Record<string, unknown>[];
      cancelled =
        analyses.find((item) => item.status === "cancelled" || item.status === "failed") ?? null;
    }
    expect(cancelled).not.toBeNull();
    expect(cancelled?.status).toBe("cancelled");
    expect(cancelled?.target).toMatchObject({
      sha256: "a9eecf37b26cd084855c530db81c2bb1b91f4c1b095a04f47aa7c20e2791f686",
    });
  }, 900_000);
});
