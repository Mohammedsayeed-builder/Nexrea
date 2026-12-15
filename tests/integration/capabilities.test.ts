import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import {
  assertFixturesPresent,
  connectReader,
  serverEnv,
  temporaryDirectory,
} from "./helpers.js";

const node = process.execPath;
let client: Client | null = null;
let cleanup: (() => Promise<void>) | null = null;

beforeAll(async () => {
  assertFixturesPresent();
  const root = await temporaryDirectory("reaforge-int-caps");
  cleanup = async () => {
    const { rm } = await import("node:fs/promises");
    await rm(root, { recursive: true, force: true });
  };
  client = await connectReader(
    node,
    serverEnv({ stateDir: `${root}/state`, reportsDir: `${root}/reports` }),
  );
});

afterAll(async () => {
  await client?.close();
  await cleanup?.();
});

describe("reader server capabilities (real REA process)", () => {
  it("advertises exactly the reader namespace with safe annotations", async () => {
    const listed = await client!.listTools();
    const names = listed.tools.map((tool) => tool.name).sort();
    expect(names).toHaveLength(17);
    expect(names.every((name) => name.startsWith("reaforge_"))).toBe(true);
    expect(names).toEqual(
      expect.arrayContaining([
        "reaforge_analyze",
        "reaforge_capabilities",
        "reaforge_components",
        "reaforge_evidence",
        "reaforge_findings",
        "reaforge_graph",
        "reaforge_inspect_class",
        "reaforge_inspect_method",
        "reaforge_investigate_feature",
        "reaforge_list_analyses",
        "reaforge_report",
        "reaforge_search",
        "reaforge_summary",
        "reaforge_trace_references",
        "reaforge_trace_workflow",
      ]),
    );
    for (const tool of listed.tools) {
      expect(tool.description?.length ?? 0).toBeGreaterThan(20);
      expect(tool.inputSchema).toMatchObject({ type: "object" });
      expect(tool.annotations?.openWorldHint).toBe(false);
    }
    const analyze = listed.tools.find((tool) => tool.name === "reaforge_analyze");
    expect(analyze?.annotations).toMatchObject({
      readOnlyHint: false,
      destructiveHint: false,
    });
    const capabilities = listed.tools.find((tool) => tool.name === "reaforge_capabilities");
    expect(capabilities?.annotations).toMatchObject({ readOnlyHint: true });
  });

  it("reports live REA identity, compatibility, providers and bounded output", async () => {
    const result = await client!.callTool(
      { name: "reaforge_capabilities", arguments: {} },
      undefined,
      { timeout: 180_000 },
    );
    expect(result.isError).toBeUndefined();
    const payload = result.structuredContent as Record<string, unknown>;
    expect(payload.connected).toBe(true);
    expect(payload.server).toMatchObject({ name: "rea", version: "7.1.0" });
    expect(payload.tool_count).toBe(285);
    const compatibility = payload.compatibility as Record<string, unknown>;
    expect(compatibility.status).toBe("compatible");
    expect(compatibility.discovered_version).toBe("7.1.0");
    expect(compatibility.missing_required).toEqual([]);
    expect(compatibility.schema_issues).toEqual([]);
    expect(compatibility.catalog_fingerprint).toMatch(/^[0-9a-f]{64}$/u);
    expect(compatibility.schema_fingerprints).toHaveProperty("inspect_android_package");
    const providers = payload.providers as { id: string; status: string }[];
    expect(providers.find((provider) => provider.id === "jadx")?.status).toBe(
      "configured-unverified",
    );
    expect(providers.find((provider) => provider.id === "apktool")?.status).toBe("ready");
    expect(payload.reader).toMatchObject({
      name: "REAforge",
      static_only: true,
      tested_rea_version: "7.1.0",
    });
    const text = (result.content[0] as { text: string }).text;
    expect(text.length).toBeLessThanOrEqual(24_000);
    expect(text).toContain("rea");
  });

  it("lists no analyses in a fresh state directory", async () => {
    const result = await client!.callTool(
      { name: "reaforge_list_analyses", arguments: {} },
      undefined,
      { timeout: 60_000 },
    );
    expect(result.isError).toBeUndefined();
    expect(result.structuredContent).toMatchObject({ count: 0, analyses: [] });
  });
});
