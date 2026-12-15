import { describe, expect, it } from "vitest";
import { buildGraph, type GraphBuildInput } from "../../src/analysis/graph.js";
import type { ClassInspection, MethodInspection, ReferenceTrace } from "../../src/analysis/types.js";
import { component, packageFacts } from "./fixtures.js";

const classInspection: ClassInspection = {
  class_name: "com.example.app.MainActivity",
  methods: [
    {
      name: "onCreate",
      reported_signature: "onCreate(android.os.Bundle): void",
      overload_index: 0,
      is_constructor: false,
      dex_descriptor: "(Landroid/os/Bundle;)V",
    },
  ],
  fields: [
    { name: "TAG", type: "java.lang.String", static_value: '"Main"' },
  ],
  inner_classes: [],
  method_count: 1,
  evidence_id: "ev_class",
  retained_evidence_id: "ev_class_parent",
  limitations: [],
};

const methodInspection: MethodInspection = {
  class_name: "com.example.app.MainActivity",
  method_name: "onCreate",
  overload_index: 0,
  reported_signature: "onCreate(android.os.Bundle): void",
  representation: "java",
  body_status: "available",
  source_excerpt: 'request("https://api.example.com/login");',
  evidence_id: "ev_method",
  retained_evidence_id: "ev_method_parent",
  limitations: [],
};

const trace: ReferenceTrace = {
  class_name: "com.example.app.MainActivity",
  method_name: "onCreate",
  overload_index: 0,
  total: 2,
  references: [
    {
      name: "launch",
      containing_class: "com.example.app.Startup",
      reported_full_name: "com.example.app.Startup.launch",
      kind: "method",
      source_selector: null,
    },
    {
      name: "start",
      containing_class: "?",
      reported_full_name: "com.example.app.Unknown.start",
      kind: "method",
      source_selector: null,
    },
  ],
  evidence_id: "ev_trace",
  retained_evidence_id: "ev_trace_parent",
  limitations: [],
};

function input(overrides: Partial<GraphBuildInput> = {}): GraphBuildInput {
  return {
    packageFacts: packageFacts(),
    components: [
      component({
        kind: "activity",
        name: "com.example.app.MainActivity",
        actions: ["android.intent.action.MAIN"],
        categories: ["android.intent.category.LAUNCHER"],
      }),
    ],
    classes: [classInspection],
    methods: [methodInspection],
    traces: [trace],
    signature: null,
    projection: {
      nativeLibraries: ["lib/arm64-v8a/libexample.so"],
      dexEntries: ["classes.dex"],
      runtimeFamilies: ["dalvik-art"],
      signingEntries: [],
      resourceEntries: ["resources.arsc"],
      bridgeCandidates: 0,
      evidenceId: "ev_projection",
    },
    features: [
      {
        feature_id: "apfeat_1",
        query: "How does login work?",
        summary: "Login candidate found.",
        status: "supported",
        candidates: [
          {
            class_name: "com.example.app.LoginActivity",
            score: 8,
            matched_terms: ["login"],
            method_names: [],
            evidence_id: "ev_search",
            inspected: false,
          },
        ],
        observations: [],
        method_evidence: [],
        evidence_refs: ["ev_search"],
        limitations: [],
        next_investigations: [],
      },
    ],
    maxNodes: 500,
    maxEdges: 1_000,
    ...overrides,
  };
}

const nodeIds = (graph: ReturnType<typeof buildGraph>): Set<string> =>
  new Set(graph.nodes.map((node) => node.node_id));

describe("buildGraph", () => {
  it("builds a provenance graph with only resolvable edges", () => {
    const graph = buildGraph(input());
    const ids = nodeIds(graph);
    expect(graph.nodes.length).toBeGreaterThan(0);
    expect(graph.edges.length).toBeGreaterThan(0);
    for (const edge of graph.edges) {
      expect(ids.has(edge.from)).toBe(true);
      expect(ids.has(edge.to)).toBe(true);
    }
    expect(graph.truncated_edges).toBe(0);
    const kinds = new Set(graph.edges.map((edge) => edge.kind));
    for (const expected of [
      "declares",
      "handles-intent",
      "references",
      "requests-permission",
      "declares-method",
      "exposes-endpoint",
      "contains-dex",
      "loads-library",
      "relates-to-feature",
      "implements",
    ]) {
      expect(kinds.has(expected)).toBe(true);
    }
  });

  it("marks static edges with fact/derivation/hypothesis provenance", () => {
    const graph = buildGraph(input());
    const endpoint = graph.edges.find((edge) => edge.kind === "exposes-endpoint");
    expect(endpoint?.status).toBe("hypothesis");
    expect(endpoint?.confidence).toBe("low");
    const methodEdge = graph.edges.find((edge) => edge.kind === "declares-method");
    expect(methodEdge?.status).toBe("fact");
    const referenceEdge = graph.edges.find((edge) => edge.kind === "references");
    expect(referenceEdge?.status).toBe("fact");
    expect(referenceEdge?.limitations.join(" ")).toMatch(/Static references do not establish runtime calls/u);
    // A "?" containing class is not invented as a caller node.
    expect(graph.nodes.some((node) => node.name === "?")).toBe(false);
  });

  it("adds app, permission, component, class, method, dex, native, feature and endpoint nodes", () => {
    const graph = buildGraph(input());
    const types = new Set(graph.nodes.map((node) => node.type));
    expect(types).toEqual(
      new Set([
        "app",
        "permission",
        "component",
        "class",
        "method",
        "intent-action",
        "endpoint",
        "native-library",
        "dex",
        "feature",
      ]),
    );
  });

  it("enforces node and edge budgets without dangling references", () => {
    const graph = buildGraph(input({ maxNodes: 3, maxEdges: 1 }));
    const ids = nodeIds(graph);
    expect(graph.nodes.length).toBeLessThanOrEqual(3);
    expect(graph.edges.length).toBeLessThanOrEqual(1);
    expect(graph.truncated_nodes).toBeGreaterThan(0);
    expect(graph.truncated_edges).toBeGreaterThan(0);
    for (const edge of graph.edges) {
      expect(ids.has(edge.from)).toBe(true);
      expect(ids.has(edge.to)).toBe(true);
    }
  });
});
