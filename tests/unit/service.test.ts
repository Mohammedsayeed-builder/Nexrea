import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ReaderService } from "../../src/analysis/orchestrator.js";
import { AnalysisStore } from "../../src/analysis/store.js";
import type { ClassInspection, Finding } from "../../src/analysis/types.js";
import type { ReaderConfig } from "../../src/config.js";
import type { ReaCatalog, ReaMcpClient } from "../../src/rea/client.js";
import { component, record } from "./fixtures.js";
import { loadEvidence, outcomeFor } from "./helpers.js";

const directories: string[] = [];

async function setup(): Promise<{
  config: ReaderConfig;
  store: AnalysisStore;
  service: ReaderService;
  id: string;
}> {
  const directory = await mkdtemp(join(tmpdir(), "nexrea-service-"));
  directories.push(directory);
  const config: ReaderConfig = {
    stateDir: join(directory, "state"),
    reportsDir: join(directory, "reports"),
    reaCommand: process.execPath,
    reaArgs: ["mcp"],
    reaCwd: null,
    reaEnv: {},
    reaTimeoutMs: 1_000,
    maxOutputChars: 24_000,
    maxStoredEvidence: 100,
    maxGraphNodes: 100,
    maxGraphEdges: 100,
  };
  const store = new AnalysisStore({ config });
  const service = new ReaderService({ config, store });
  await store.save(recordFixture());
  return { config, store, service, id: "nexrea_0123456789abcdef0123456789abcdef" };
}

function recordFixture() {
  const finding = (overrides: Partial<Finding>): Finding => ({
    finding_id: "apf_00000000000000000000000000000001",
    category: "attack-surface",
    title: "Exported component surface",
    statement: "One exported declaration.",
    kind: "derivation",
    confidence: "medium",
    review_priority: "medium",
    evidence_refs: ["ev_component"],
    limitations: [],
    ...overrides,
  });
  const inspected: ClassInspection = {
    class_name: "com.example.app.MainActivity",
    methods: [
      {
        name: "onCreate",
        reported_signature: "onCreate(): void",
        overload_index: 0,
        is_constructor: false,
        dex_descriptor: "()V",
      },
    ],
    fields: [],
    inner_classes: [],
    method_count: 1,
    evidence_id: "ev_class",
    retained_evidence_id: "ev_class_parent",
    limitations: [],
  };
  return record({
    analysis_id: "nexrea_0123456789abcdef0123456789abcdef",
    findings: [
      finding({ review_priority: "low", title: "Low finding", category: "permission" }),
      finding({ review_priority: "high", title: "High finding", category: "attack-surface" }),
    ],
    observations: [
      {
        observation_id: "apo_00000000000000000000000000000001",
        kind: "fact",
        statement: "Package was projected.",
        confidence: "high",
        evidence_refs: ["ev_package"],
        reasoning_summary: "Manifest projection.",
        limitations: [],
      },
    ],
    classes: [inspected],
    evidence: [
      {
        evidence_id: "ev_package",
        upstream_server: "rea",
        upstream_server_version: "7.1.0",
        upstream_tool: "inspect_android_package",
        operation: "inspect_android_package",
        provider: "jadx",
        provider_version: "0.8.0",
        subject_sha256: null,
        parent_evidence_id: null,
        confidence: "observed",
        authority: "shipped-artifact",
        limitations: [],
        locations: [],
        recorded_at: "2026-01-01T00:00:00.000Z",
      },
      {
        evidence_id: "ev_component",
        upstream_server: "rea",
        upstream_server_version: "7.1.0",
        upstream_tool: "inspect_analysis_view",
        operation: "inspect_analysis_view",
        provider: "rea-analysis-view",
        provider_version: "1",
        subject_sha256: null,
        parent_evidence_id: null,
        confidence: "derived",
        authority: "shipped-artifact",
        limitations: [],
        locations: [],
        recorded_at: "2026-01-01T00:00:00.000Z",
      },
      {
        evidence_id: "ev_class",
        upstream_server: "rea",
        upstream_server_version: "7.1.0",
        upstream_tool: "inspect_android_class",
        operation: "inspect_android_class",
        provider: "jadx",
        provider_version: "0.8.0",
        subject_sha256: null,
        parent_evidence_id: null,
        confidence: "observed",
        authority: "shipped-artifact",
        limitations: [],
        locations: [],
        recorded_at: "2026-01-01T00:00:00.000Z",
      },
    ],
    components: [
      component({
        kind: "activity",
        name: "com.example.app.MainActivity",
        authorities: null,
      }),
      component({
        kind: "provider",
        name: "com.example.app.DataProvider",
      }),
    ],
  });
}

afterEach(async () => {
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

describe("ReaderService read APIs", () => {
  it("returns a bounded summary with identity, coverage and counts", async () => {
    const { service, id } = await setup();
    const summary = (await service.summary(id)) as Record<string, unknown>;
    expect(summary).toMatchObject({
      analysis_id: id,
      target: { filename: "example.apk" },
      status: "complete",
      static_only: true,
      counts: {
        components: 2,
        classes_inspected: 1,
        findings: 2,
      },
      coverage: {
        components: { status: "complete" },
        signature: "not-inspected",
      },
    });
    expect((summary.top_findings as readonly { title: string }[])[0]?.title).toBe(
      "High finding",
    );
  });

  it("filters and pages components by kind, export state, name and authority", async () => {
    const { service, id } = await setup();
    const providers = (await service.components(id, { kind: "provider" })) as Record<string, unknown>;
    expect(providers.total).toBe(1);
    expect((providers.components as readonly { name: string }[])[0]?.name).toBe(
      "com.example.app.DataProvider",
    );
    const exported = (await service.components(id, { exported: true })) as Record<string, unknown>;
    expect(exported.total).toBe(2);
    const bySearch = (await service.components(id, { search: "DATAPROVIDER" })) as Record<string, unknown>;
    expect(bySearch.total).toBe(1);
    const byAuthority = (await service.components(id, { search: "app.data" })) as Record<string, unknown>;
    expect(byAuthority.total).toBe(1);
    const missingPermission = (await service.components(id, { missing_permission: true })) as Record<string, unknown>;
    expect(missingPermission.total).toBe(2);
    const page = (await service.components(id, { limit: 1, offset: 1 })) as Record<string, unknown>;
    expect(page).toMatchObject({ total: 2, offset: 1, limit: 1, next_offset: null });
    expect((page.components as readonly unknown[]).length).toBe(1);
  });

  it("sorts findings by review priority and filters by category/priority/kind", async () => {
    const { service, id } = await setup();
    const findings = (await service.findings(id)) as Record<string, unknown>;
    const items = findings.findings as readonly Finding[];
    expect(items[0]?.title).toBe("High finding");
    expect(items[1]?.title).toBe("Low finding");
    expect(findings).toMatchObject({
      counts: { findings: 2, high: 1, low: 1, observations: 1 },
      observations_truncated: 0,
    });
    const filtered = (await service.findings(id, {
      priority: "high",
      category: "attack-surface",
      kind: "derivation",
    })) as Record<string, unknown>;
    expect(filtered.total).toBe(1);
    const permissions = (await service.findings(id, { category: "permission" })) as Record<string, unknown>;
    expect(permissions.total).toBe(1);
  });

  it("pages evidence with tool filters and integrity counters", async () => {
    const { service, id } = await setup();
    const all = (await service.evidence(id)) as Record<string, unknown>;
    expect(all.total).toBe(3);
    expect((all.integrity as Record<string, unknown>).stored_evidence_count).toBe(3);
    const filtered = (await service.evidence(id, { tool: "inspect_android_package" })) as Record<string, unknown>;
    expect(filtered.total).toBe(1);
    const exact = (await service.evidence(id, { evidence_id: "ev_class" })) as Record<string, unknown>;
    expect(exact.total).toBe(1);
    expect((exact.evidence as readonly { evidence_id: string }[])[0]?.evidence_id).toBe("ev_class");
  });

  it("searches inspected classes and rejects invalid analysis ids", async () => {
    const { service, id } = await setup();
    const classes = (await service.classes(id, { search: "main" })) as Record<string, unknown>;
    expect(classes.total).toBe(1);
    expect((classes.classes as readonly { class_name: string }[])[0]?.class_name).toBe(
      "com.example.app.MainActivity",
    );
    await expect(service.summary("nexrea_" + "0".repeat(32))).rejects.toMatchObject({
      code: "READER_ANALYSIS_NOT_FOUND",
    });
  });

  it("builds summary, JSON and Markdown reports with explicit write behavior", async () => {
    const { service, id, config } = await setup();
    const summary = (await service.report(id, "summary")) as Record<string, unknown>;
    expect(summary).toMatchObject({ analysis_id: id, format: "summary", report_path: null, written: false });
    const overview = summary.dossier as Record<string, unknown>;
    expect(overview.disclaimer).toMatch(/static evidence only/u);
    expect(overview.overview_note).toMatch(/Summary-first/u);
    expect(overview.evidence).toMatchObject({
      stored: 3,
      integrity: { unresolved_evidence_count: 0 },
    });

    const dryMarkdown = (await service.report(id, "markdown", { write: false })) as Record<string, unknown>;
    expect(dryMarkdown.report_path).toBeNull();
    expect(dryMarkdown.written).toBe(false);
    expect(dryMarkdown.markdown).toContain("# APK Understanding Dossier");
    expect(dryMarkdown.content_truncated).toBe(false);
    expect(dryMarkdown.report_bytes).toBeTypeOf("number");
    expect(dryMarkdown.report_sha256).toMatch(/^[0-9a-f]{64}$/u);
    expect(dryMarkdown.summary).toMatchObject({ analysis_id: id });

    const markdown = (await service.report(id, "markdown")) as Record<string, unknown>;
    expect(markdown.written).toBe(true);
    expect(markdown.report_path).toBe(join(config.reportsDir, `${id}.md`));
    expect(markdown.report_bytes).toBeTypeOf("number");
    expect((await stat(markdown.report_path as string)).mode & 0o777).toBe(0o600);

    const dryJson = (await service.report(id, "json", { write: false })) as Record<string, unknown>;
    expect(dryJson).toMatchObject({
      report_path: null,
      written: false,
      content_omitted: true,
    });
    expect(dryJson.report_sha256).toMatch(/^[0-9a-f]{64}$/u);

    const json = (await service.report(id, "json")) as Record<string, unknown>;
    expect(json.report_path).toBe(join(config.reportsDir, `${id}.json`));
    expect(json.report_sha256).toMatch(/^[0-9a-f]{64}$/u);
    expect((await stat(json.report_path as string)).mode & 0o777).toBe(0o600);
  });

  it("keeps a completed analysis status after on-demand enrichment", async () => {
    const { config, store, id } = await setup();
    const catalog: ReaCatalog = {
      server: { name: "rea", version: "7.1.0" },
      protocol_version: null,
      tools: [
        ["inspect_android_package", ["path"]],
        ["search_android_classes", ["path", "query"]],
        ["inspect_android_class", ["path", "class_name"]],
        ["inspect_android_method", ["path", "class_name", "method_name"]],
        ["trace_android_references", ["path", "class_name"]],
      ].map(([name, required]) => ({
        name: name as string,
        inputSchema: {
          type: "object",
          properties: Object.fromEntries((required as string[]).map((key) => [key, { type: "string" }])),
        },
      })),
      tool_count: 5,
      schema_fingerprints: {},
      listed_at: new Date().toISOString(),
      pages: 1,
    };
    const client = {
      config: { reaEnv: {} },
      ensureConnected: async () => catalog,
      callTool: async () => outcomeFor(loadEvidence("class-search.json"), "search_android_classes"),
    } as unknown as ReaMcpClient;
    const serviceWithClient = new ReaderService({ config, store, client });
    await serviceWithClient.search(id, "MainActivity");
    expect((await serviceWithClient.summary(id)).status).toBe("complete");
    expect((await store.get(id)).status).toBe("complete");
  });
});
