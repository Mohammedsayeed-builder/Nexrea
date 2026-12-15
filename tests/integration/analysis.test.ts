import { readFile, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import {
  API_DEMOS_APK,
  API_DEMOS_SHA256,
  assertFixturesPresent,
  connectReader,
  serverEnv,
  temporaryDirectory,
} from "./helpers.js";

let client: Client;
let root: string;
let stateDir: string;
let reportsDir: string;
let analysisId: string;
let analyzeResult: Record<string, unknown>;

const call = async (
  name: string,
  args: Record<string, unknown>,
  timeout = 300_000,
): Promise<CallToolResult> => {
  const result = await client.callTool({ name, arguments: args }, undefined, { timeout });
  if (result.isError === true) {
    throw new Error(`Reader tool ${name} failed: ${JSON.stringify(result.structuredContent)}`);
  }
  return result;
};

const structured = (result: CallToolResult): Record<string, unknown> =>
  result.structuredContent as Record<string, unknown>;

beforeAll(async () => {
  assertFixturesPresent();
  root = await temporaryDirectory("reaforge-int-analysis");
  stateDir = join(root, "state");
  reportsDir = join(root, "reports");
  client = await connectReader(
    process.execPath,
    serverEnv({ stateDir, reportsDir }),
  );
  const result = await call(
    "reaforge_analyze",
    {
      path: API_DEMOS_APK,
      profile: "deep",
      question: "How does the app show a list of API demos?",
      max_inspected_classes: 5,
      max_inspected_methods: 4,
    },
    1_500_000,
  );
  analyzeResult = structured(result);
  analysisId = analyzeResult.analysis_id as string;
}, 1_600_000);

afterAll(async () => {
  await client?.close();
  if (root !== undefined) await rm(root, { recursive: true, force: true });
});

describe("real ApiDemos deep analysis through REA/JADX/Apktool", () => {
  it("returns a complete static analysis with digest, coverage and REA provenance", () => {
    expect(analysisId).toMatch(/^reaforge_[0-9a-f]{32}$/u);
    expect(analyzeResult.status).toBe("complete");
    expect(analyzeResult.diagnostics).toEqual([]);
    const summary = analyzeResult.summary as Record<string, unknown>;
    expect(summary).toMatchObject({
      analysis_id: analysisId,
      status: "complete",
      profile: "deep",
      static_only: true,
      target: {
        filename: "ApiDemos-debug.apk",
        bytes: 6_521_217,
        sha256: API_DEMOS_SHA256,
        upstream_sha256: API_DEMOS_SHA256,
        digest_matches: true,
      },
      rea: {
        server_name: "rea",
        server_version: "7.1.0",
        tool_count: 285,
        tested_version: "7.1.0",
      },
    });
    expect((summary.counts as Record<string, number>).components).toBe(355);
    expect(summary.coverage).toMatchObject({
      signature: "inspected-structure-only",
      projection: "projected",
      flutter: "not-detected",
    });
    expect(
      (summary.coverage as Record<string, unknown>).components,
    ).toMatchObject({ status: "complete", returned: 355, total: 355 });
    expect((summary.top_findings as unknown[]).length).toBeGreaterThanOrEqual(3);
  });

  it("preserves verified package, signature, resource, native and graph facts", async () => {
    const summary = structured(await call("reaforge_summary", { analysis_id: analysisId }));
    expect(summary.package).toMatchObject({
      package_name: "io.appium.android.apis",
      version_name: "6.0.18",
      version_code: "44",
      min_sdk: "26",
      target_sdk: "33",
      class_count: 2876,
      resource_count: 869,
    });
    const coverage = summary.coverage as Record<string, unknown>;
    expect(coverage.resources).toBe("partial");
    expect(coverage.graph_truncated).toMatchObject({ nodes: 0, edges: 0 });

    const json = await call(
      "reaforge_report",
      { analysis_id: analysisId, format: "json", write: false },
      120_000,
    );
    const dossier = structured(json).dossier as Record<string, unknown>;
    expect(dossier.resources).toMatchObject({
      status: "partial",
      string_count: 967,
    });
    expect(
      ((dossier.resources as Record<string, unknown>).locales as string[]).some((locale) =>
        locale.startsWith("en"),
      ),
    ).toBe(true);
    expect(dossier.signing).toMatchObject({
      schemes: { v2: { present: true, signers: 1 } },
      signer_count: 1,
      signer_certificate_sha256: [
        "73c9524ffc862b22e62c1208425830c0973b9a98636c8422b1a7671cdee28fde",
      ],
      verified: false,
    });
    expect(dossier.native).toMatchObject({ dex_entries: expect.any(Array) });
    expect(
      ((dossier.native as Record<string, unknown>).dex_entries as unknown[]).length,
    ).toBe(13);
    expect(dossier.counts).toMatchObject({ components: 355, classes_inspected: 5 });
    expect(dossier.findings).toMatchObject({
      counts: expect.objectContaining({ total: expect.any(Number) }),
    });
    expect(
      ((dossier.findings as Record<string, unknown>).top as unknown[]).length,
    ).toBeGreaterThanOrEqual(4);
  });

  it("pages and filters components without concealing coverage", async () => {
    const page = structured(
      await call("reaforge_components", {
        analysis_id: analysisId,
        offset: 0,
        limit: 25,
      }),
    );
    expect(page).toMatchObject({
      total: 355,
      offset: 0,
      limit: 25,
      next_offset: 25,
      coverage: { status: "complete", returned: 355, total: 355 },
    });
    expect((page.components as unknown[]).length).toBe(25);

    const providers = structured(
      await call("reaforge_components", {
        analysis_id: analysisId,
        kind: "provider",
        limit: 10,
      }),
    );
    expect(providers.total).toBe(4);
    const providerRows = providers.components as Record<string, unknown>[];
    expect(providerRows.every((row) => row.kind === "provider")).toBe(true);
    const authority = (providerRows[0]?.authorities as string[] | null)?.[0];
    expect(authority).toBeTypeOf("string");
    const byAuthority = structured(
      await call("reaforge_components", {
        analysis_id: analysisId,
        search: authority,
        limit: 10,
      }),
    );
    expect(byAuthority.total).toBeGreaterThanOrEqual(1);
    expect(
      (byAuthority.components as Record<string, unknown>[]).some((row) =>
        ((row.authorities as string[] | null) ?? []).includes(authority as string),
      ),
    ).toBe(true);

    const exported = structured(
      await call("reaforge_components", {
        analysis_id: analysisId,
        exported: true,
        limit: 1,
      }),
    );
    expect(exported.total).toBeGreaterThanOrEqual(330);
    const missing = structured(
      await call("reaforge_components", {
        analysis_id: analysisId,
        missing_permission: true,
        limit: 1,
      }),
    );
    expect(missing.total).toBeGreaterThanOrEqual(300);
  });

  it("pages findings in review order and exposes evidence-backed categories", async () => {
    const all = structured(
      await call("reaforge_findings", { analysis_id: analysisId, limit: 100 }),
    );
    const findings = all.findings as Record<string, unknown>[];
    expect(all.total).toBeGreaterThanOrEqual(4);
    expect(findings[0]?.review_priority).toBe("high");
    const priorities = findings.map((finding) => finding.review_priority);
    const weight = { high: 0, medium: 1, low: 2 } as Record<string, number>;
    const order = priorities.map((priority) => weight[priority as string] ?? 9);
    expect(order).toEqual([...order].sort((left, right) => left - right));
    expect(findings.map((finding) => finding.category)).toEqual(
      expect.arrayContaining(["attack-surface", "permission", "signing", "feature"]),
    );
    expect(findings.every((finding) => Array.isArray(finding.evidence_refs))).toBe(true);
    expect(findings.find((finding) => finding.category === "feature")).toMatchObject({
      kind: "hypothesis",
    });
    expect(findings.find((finding) => finding.category === "permission")).toMatchObject({
      kind: "fact",
    });

    const high = structured(
      await call("reaforge_findings", {
        analysis_id: analysisId,
        priority: "high",
        limit: 10,
      }),
    );
    expect(high.total).toBeGreaterThanOrEqual(1);
    expect(
      (high.findings as Record<string, unknown>[]).every(
        (finding) => finding.review_priority === "high",
      ),
    ).toBe(true);
    const observations = structured(
      await call("reaforge_findings", {
        analysis_id: analysisId,
        include_observations: true,
      }),
    );
    expect((observations.observations as unknown[]).length).toBeGreaterThan(0);
  });

  it("keeps evidence references resolved and filterable", async () => {
    const all = structured(
      await call("reaforge_evidence", { analysis_id: analysisId, limit: 10 }),
    );
    expect(all.total).toBeGreaterThanOrEqual(30);
    expect(all.next_offset).toBe(10);
    const integrity = all.integrity as Record<string, unknown>;
    expect(integrity).toMatchObject({
      unresolved_evidence_count: 0,
      unresolved_evidence_refs: [],
    });
    expect(integrity.referenced_evidence_count as number).toBeLessThanOrEqual(
      integrity.stored_evidence_count as number,
    );
    expect(integrity.stored_evidence_count).toBe(all.total);
    const evidence = all.evidence as Record<string, unknown>[];
    expect(
      evidence.every((item) => /^ev_[0-9a-f]{64}$/u.test(item.evidence_id as string)),
    ).toBe(true);

    const signatures = structured(
      await call("reaforge_evidence", {
        analysis_id: analysisId,
        tool: "inspect_apk_signature",
      }),
    );
    expect(signatures.total).toBe(1);
    const exact = structured(
      await call("reaforge_evidence", {
        analysis_id: analysisId,
        evidence_id: evidence[0]?.evidence_id,
      }),
    );
    expect(exact.total).toBe(1);
  });

  it("projects a bounded provenance graph with valid endpoint references", async () => {
    const graph = structured(
      await call("reaforge_graph", {
        analysis_id: analysisId,
        limit: 10,
        edge_limit: 20,
      }),
    );
    const counts = graph.counts as Record<string, number>;
    expect(counts.nodes).toBeGreaterThan(700);
    expect(counts.edges).toBeGreaterThan(1_000);
    expect(counts).toMatchObject({ truncated_nodes: 0, truncated_edges: 0 });
    const nodes = (graph.nodes as Record<string, unknown>).items as Record<string, unknown>[];
    const edges = (graph.edges as Record<string, unknown>).items as Record<string, unknown>[];
    expect(nodes.length).toBe(10);
    expect(edges.length).toBeGreaterThan(0);
    const byId = new Map(nodes.map((node) => [node.node_id as string, node]));
    for (const edge of edges) {
      expect(typeof edge.from).toBe("string");
      expect(typeof edge.to).toBe("string");
      expect(Array.isArray(edge.evidence_refs)).toBe(true);
    }
    const components = structured(
      await call("reaforge_graph", {
        analysis_id: analysisId,
        node_type: "component",
        limit: 10,
        edge_limit: 10,
      }),
    );
    expect((components.nodes as Record<string, unknown>).total).toBeGreaterThan(0);
    expect(
      ((components.nodes as Record<string, unknown>).items as Record<string, unknown>[]).every(
        (node) => node.type === "component",
      ),
    ).toBe(true);
    const nodeId = nodes[0]?.node_id as string;
    const incident = structured(
      await call("reaforge_graph", {
        analysis_id: analysisId,
        node_id: nodeId,
        limit: 10,
        edge_limit: 10,
      }),
    );
    expect((incident.nodes as Record<string, unknown>).total).toBe(1);
    expect(
      ((incident.edges as Record<string, unknown>).items as Record<string, unknown>[]).every(
        (edge) => edge.from === nodeId || edge.to === nodeId,
      ),
    ).toBe(true);
  }, 300_000);

  it("inspects a class and method through REA and persists the evidence", async () => {
    const inspection = structured(
      await call("reaforge_inspect_class", {
        analysis_id: analysisId,
        class_name: "io.appium.android.apis.ApiDemos",
        method_limit: 50,
        include_fields: true,
      }),
      300_000,
    );
    expect(inspection.static_only).toBe(true);
    const inspected = inspection.class as Record<string, unknown>;
    expect(inspected.class_name).toBe("io.appium.android.apis.ApiDemos");
    expect((inspected.methods as unknown[]).length).toBeGreaterThanOrEqual(5);
    expect(inspected.evidence_id).toMatch(/^ev_/u);
    const onCreate = (inspected.methods as Record<string, unknown>[]).find(
      (method) => method.name === "onCreate",
    );
    expect(onCreate).toBeDefined();
    expect(onCreate?.overload_index).toBeTypeOf("number");

    const method = structured(
      await call("reaforge_inspect_method", {
        analysis_id: analysisId,
        class_name: "io.appium.android.apis.ApiDemos",
        method_name: "onCreate",
        overload_index: onCreate?.overload_index,
      }),
      300_000,
    );
    const methodRecord = method.method as Record<string, unknown>;
    expect(methodRecord).toMatchObject({
      class_name: "io.appium.android.apis.ApiDemos",
      method_name: "onCreate",
    });
    expect((methodRecord.source_excerpt as string).length).toBeGreaterThan(10);
    expect(methodRecord.evidence_id).toMatch(/^ev_/u);

    const classes = structured(
      await call("reaforge_classes", {
        analysis_id: analysisId,
        search: "ApiDemos",
      }),
    );
    expect(classes.total).toBeGreaterThanOrEqual(2);
    expect(
      (classes.classes as Record<string, unknown>[]).map((item) => item.class_name),
    ).toEqual(expect.arrayContaining(["io.appium.android.apis.ApiDemos"]));
    expect((classes.methods as unknown[]).length).toBeGreaterThan(0);
  }, 600_000);

  it("traces references and a bounded reverse workflow with explicit limits", async () => {
    const trace = structured(
      await call(
        "reaforge_trace_references",
        {
          analysis_id: analysisId,
          class_name: "io.appium.android.apis.ApiDemos",
          method_name: "onCreate",
          overload_index: 0,
          reference_limit: 25,
        },
        300_000,
      ),
    );
    const traceRecord = trace.trace as Record<string, unknown>;
    expect(traceRecord).toMatchObject({
      class_name: "io.appium.android.apis.ApiDemos",
      method_name: "onCreate",
    });
    expect(traceRecord.total).toBeTypeOf("number");
    expect((traceRecord.references as unknown[]).length).toBeLessThanOrEqual(25);
    expect(traceRecord.evidence_id).toMatch(/^ev_/u);

    const workflow = structured(
      await call(
        "reaforge_trace_workflow",
        {
          analysis_id: analysisId,
          target_class: "io.appium.android.apis.ApiDemosApplication",
          target_method: "onCreate",
          max_depth: 2,
          max_nodes: 8,
        },
        600_000,
      ),
    );
    const workflowRecord = workflow.workflow as Record<string, unknown>;
    expect(workflowRecord.target_class).toBe("io.appium.android.apis.ApiDemosApplication");
    expect(workflowRecord).toMatchObject({
      max_depth: 2,
      max_nodes: 8,
    });
    expect(Array.isArray(workflowRecord.nodes)).toBe(true);
    expect(typeof workflowRecord.truncated).toBe("boolean");
    expect(workflow.note).toMatch(/not a runtime call trace/u);
  }, 900_000);

  it("searches top-level class names and records search evidence", async () => {
    const result = structured(
      await call(
        "reaforge_search",
        { analysis_id: analysisId, query: "ApiDemos", limit: 50 },
        300_000,
      ),
    );
    expect(result.total_classes).toBeGreaterThanOrEqual(2);
    expect(result.matches).toEqual(
      expect.arrayContaining([
        "io.appium.android.apis.ApiDemos",
        "io.appium.android.apis.ApiDemosApplication",
      ]),
    );
    expect(result.evidence_id).toMatch(/^ev_/u);
    expect(result.coverage).toBeDefined();
  }, 300_000);

  it("runs an additional bounded feature investigation", async () => {
    const result = structured(
      await call(
        "reaforge_investigate_feature",
        {
          analysis_id: analysisId,
          question: "How does the app use the camera?",
          max_inspected_classes: 2,
          max_inspected_methods: 1,
        },
        600_000,
      ),
    );
    const feature = result.feature as Record<string, unknown>;
    expect(feature.query).toBe("How does the app use the camera?");
    expect(["supported", "weak", "unknown"]).toContain(feature.status);
    expect((feature.candidates as unknown[]).length).toBeLessThanOrEqual(2);
    expect(feature.summary).toMatch(/static|candidates|not established/iu);
    const features = structured(
      await call("reaforge_features", { analysis_id: analysisId, limit: 10 }),
    );
    expect(features.total).toBeGreaterThanOrEqual(2);
  }, 900_000);

  it("writes mode-0600 JSON and Markdown dossiers that preserve provenance", async () => {
    const json = structured(
      await call(
        "reaforge_report",
        { analysis_id: analysisId, format: "json" },
        120_000,
      ),
    );
    expect(json).toMatchObject({ format: "json", written: true });
    const jsonPath = json.report_path as string;
    expect(jsonPath).toBe(join(reportsDir, `${analysisId}.json`));
    expect((await stat(jsonPath)).mode & 0o777).toBe(0o600);
    const report = JSON.parse(await readFile(jsonPath, "utf8")) as Record<string, unknown>;
    expect(report).toMatchObject({
      report_schema_version: "1.0",
      generator: { name: "REAforge", static_only: true },
    });
    const analysis = report.analysis as Record<string, unknown>;
    expect(analysis.analysis_id).toBe(analysisId);
    expect((analysis.apk as Record<string, unknown>).sha256).toBe(API_DEMOS_SHA256);
    const dossier = report.dossier as Record<string, unknown>;
    expect(dossier).toMatchObject({
      analysis_id: analysisId,
      target: { sha256: API_DEMOS_SHA256, digest_matches: true },
    });
    expect(dossier.integrity).toMatchObject({ unresolved_evidence_count: 0 });
    expect(dossier.disclaimer).toMatch(/not executed/u);
    expect(dossier.disclaimer).toMatch(/not vulnerability or malware verdicts/u);

    const markdown = structured(
      await call(
        "reaforge_report",
        { analysis_id: analysisId, format: "markdown" },
        120_000,
      ),
    );
    const markdownPath = markdown.report_path as string;
    expect(markdownPath).toBe(join(reportsDir, `${analysisId}.md`));
    expect((await stat(markdownPath)).mode & 0o777).toBe(0o600);
    const text = await readFile(markdownPath, "utf8");
    expect(text).toContain(`# APK Understanding Dossier — ApiDemos-debug.apk`);
    expect(text).toContain(API_DEMOS_SHA256);
    expect(text).toContain("## Coverage");
    expect(text).toContain("## Findings");
    expect(text).toContain("## Evidence index");
    expect(text).toContain("**Static only.**");
    expect(text).not.toContain("undefined");
    for (const id of ["ev_"]) {
      expect(text).toContain(id);
    }
  }, 300_000);

  it("persists the analysis for a fresh reader process", async () => {
    const second = await connectReader(
      process.execPath,
      serverEnv({ stateDir, reportsDir }),
    );
    try {
      const listed = await second.callTool(
        { name: "reaforge_list_analyses", arguments: { limit: 10 } },
        undefined,
        { timeout: 60_000 },
      );
      const analyses = (listed.structuredContent as Record<string, unknown>)
        .analyses as Record<string, unknown>[];
      expect(analyses.map((item) => item.analysis_id)).toContain(analysisId);
      const summary = await second.callTool(
        { name: "reaforge_summary", arguments: { analysis_id: analysisId } },
        undefined,
        { timeout: 60_000 },
      );
      expect(summary.structuredContent).toMatchObject({
        analysis_id: analysisId,
        target: { sha256: API_DEMOS_SHA256 },
      });
    } finally {
      await second.close();
    }
  });
});
