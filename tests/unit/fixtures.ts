import type {
  AnalysisRecord,
  ComponentRecord,
  EvidenceRef,
  PackageFacts,
} from "../../src/analysis/types.js";

export const TEST_SHA256 =
  "a9eecf37b26cd084855c530db81c2bb1b91f4c1b095a04f47aa7c20e2791f686";

export function packageFacts(overrides: Partial<PackageFacts> = {}): PackageFacts {
  return {
    package_name: "com.example.app",
    version_name: "1.2.3",
    version_code: "42",
    min_sdk: "26",
    target_sdk: "34",
    permissions: [
      "android.permission.INTERNET",
      "android.permission.CAMERA",
      "android.permission.READ_CONTACTS",
    ],
    class_count: 120,
    resource_count: 80,
    manifest_status: "complete",
    manifest_bytes: 4096,
    manifest_text_available: false,
    component_counts: { activity: 2, service: 1, receiver: 1, provider: 1 },
    engine: { name: "jadx-headless-mcp", version: "0.8.0" },
    evidence_id: "ev_package",
    retained_evidence_id: "ev_package_retained",
    ...overrides,
  };
}

export function component(overrides: Partial<ComponentRecord> = {}): ComponentRecord {
  return {
    kind: "provider",
    name: "com.example.app.DataProvider",
    declared_name: "com.example.app.DataProvider",
    exported: true,
    exported_default: null,
    permission: null,
    permission_source: "none",
    intent_filter_count: 0,
    actions: [],
    categories: [],
    authorities: ["com.example.app.data"],
    target_activity: null,
    enabled: null,
    process: null,
    intent_filters: [],
    location: { line: 21, column: 5 },
    declaration_coverage: "complete",
    source_index: 0,
    evidence_id: "ev_component",
    ...overrides,
  };
}

export function evidence(overrides: Partial<EvidenceRef> = {}): EvidenceRef {
  return {
    evidence_id: "ev_package",
    upstream_server: "rea",
    upstream_server_version: "7.1.0",
    upstream_tool: "inspect_android_package",
    operation: "inspect_android_package",
    provider: "jadx",
    provider_version: "0.8.0",
    subject_sha256: TEST_SHA256,
    parent_evidence_id: null,
    confidence: "high",
    authority: "shipped-artifact",
    limitations: [],
    locations: [],
    recorded_at: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

export function record(overrides: Partial<AnalysisRecord> = {}): AnalysisRecord {
  return {
    report_schema_version: "1.0",
    analysis_id: "reaforge_0123456789abcdef0123456789abcdef",
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:01:00.000Z",
    status: "complete",
    profile: "quick",
    question: "How does login work?",
    apk: {
      caller_path: "/tmp/example.apk",
      resolved_path: "/tmp/example.apk",
      filename: "example.apk",
      bytes: 1024,
      sha256: TEST_SHA256,
    },
    upstream_target_sha256: TEST_SHA256,
    target_digest_matches: true,
    static_only: true,
    authorization_acknowledged: true,
    rea: {
      server_name: "rea",
      server_version: "7.1.0",
      tool_count: 285,
      tested_version: "7.1.0",
      evidence_recorded: 1,
    },
    package: packageFacts(),
    components: [component()],
    components_coverage: {
      status: "complete",
      returned: 1,
      total: 1,
      note: "Read all 1 projected component declaration(s) of 1.",
    },
    signature: null,
    resources: null,
    native: null,
    flutter: null,
    projection: null,
    classes: [],
    methods: [],
    traces: [],
    features: [],
    workflows: [],
    observations: [],
    findings: [],
    graph: { nodes: [], edges: [], truncated_nodes: 0, truncated_edges: 0 },
    evidence: [evidence()],
    evidence_truncated: 0,
    limitations: ["Static only."],
    unknowns: ["Runtime behavior is unknown."],
    next_investigations: ["Inspect the launcher activity."],
    diagnostics: [],
    plan: [
      {
        id: "validate",
        label: "Admit the APK",
        status: "complete",
        detail: "Admitted.",
        evidence_ids: [],
        duration_ms: 1,
      },
    ],
    ...overrides,
  };
}
