export type ReaderObservationKind = "fact" | "derivation" | "hypothesis" | "unknown";
export type ReaderConfidence = "low" | "medium" | "high";
export type CoverageStatus = "complete" | "partial" | "unknown" | "not-requested" | "unavailable";
export type AnalysisStatus = "running" | "complete" | "partial" | "failed" | "cancelled";
export interface EvidenceRef {
    readonly evidence_id: string;
    readonly upstream_server: string;
    readonly upstream_server_version: string;
    readonly upstream_tool: string;
    readonly operation: string | null;
    readonly provider: string | null;
    readonly provider_version: string | null;
    readonly subject_sha256: string | null;
    readonly parent_evidence_id: string | null;
    readonly confidence: string | null;
    readonly authority: string | null;
    readonly limitations: readonly string[];
    readonly locations: readonly Record<string, unknown>[];
    readonly recorded_at: string;
}
export interface ReaderObservation {
    readonly observation_id: string;
    readonly kind: ReaderObservationKind;
    readonly statement: string;
    readonly confidence: ReaderConfidence;
    readonly evidence_refs: readonly string[];
    readonly reasoning_summary: string;
    readonly limitations: readonly string[];
}
export interface Finding {
    readonly finding_id: string;
    readonly category: "attack-surface" | "permission" | "component" | "signing" | "native" | "architecture" | "feature" | "data-flow" | "unknown";
    readonly title: string;
    readonly statement: string;
    readonly kind: ReaderObservationKind;
    readonly confidence: ReaderConfidence;
    readonly review_priority: "low" | "medium" | "high";
    readonly evidence_refs: readonly string[];
    readonly limitations: readonly string[];
}
export interface GraphNode {
    readonly node_id: string;
    readonly type: "app" | "component" | "class" | "method" | "permission" | "intent-action" | "native-library" | "dex" | "signer" | "feature" | "endpoint";
    readonly name: string;
    readonly label: string;
    readonly attributes: Record<string, unknown>;
    readonly evidence_refs: readonly string[];
}
export interface GraphEdge {
    readonly edge_id: string;
    readonly kind: "declares" | "implements" | "handles-intent" | "requests-permission" | "requires-permission" | "declares-method" | "references" | "loads-library" | "contains-dex" | "signed-by" | "relates-to-feature" | "exposes-endpoint";
    readonly from: string;
    readonly to: string;
    readonly status: ReaderObservationKind;
    readonly confidence: ReaderConfidence;
    readonly evidence_refs: readonly string[];
    readonly limitations: readonly string[];
}
export interface Graph {
    readonly nodes: readonly GraphNode[];
    readonly edges: readonly GraphEdge[];
    readonly truncated_nodes: number;
    readonly truncated_edges: number;
}
export interface IntentFilterRecord {
    readonly actions: readonly string[];
    readonly categories: readonly string[];
    readonly data: readonly {
        readonly scheme: string | null;
        readonly host: string | null;
        readonly port: string | null;
        readonly path: string | null;
        readonly path_prefix: string | null;
        readonly path_pattern: string | null;
        readonly mime_type: string | null;
    }[];
    readonly coverage: string | null;
}
export interface ComponentRecord {
    readonly kind: string;
    readonly name: string;
    readonly declared_name: string | null;
    readonly exported: boolean | null;
    readonly exported_default: boolean | null;
    readonly permission: string | null;
    readonly permission_source: string | null;
    readonly intent_filter_count: number | null;
    readonly actions: readonly string[];
    readonly categories: readonly string[];
    readonly authorities: readonly string[] | null;
    readonly target_activity: string | null;
    readonly enabled: boolean | null;
    readonly process: string | null;
    readonly intent_filters: readonly IntentFilterRecord[];
    readonly location: Record<string, unknown> | null;
    readonly declaration_coverage: string | null;
    readonly source_index: number | null;
    readonly evidence_id: string | null;
}
export interface PackageFacts {
    readonly package_name: string | null;
    readonly version_name: string | null;
    readonly version_code: string | null;
    readonly min_sdk: string | null;
    readonly target_sdk: string | null;
    readonly permissions: readonly string[];
    readonly class_count: number | null;
    readonly resource_count: number | null;
    readonly manifest_status: string | null;
    readonly manifest_bytes: number | null;
    readonly manifest_text_available: boolean | null;
    readonly component_counts: Record<string, number> | null;
    readonly engine: Record<string, unknown> | null;
    readonly evidence_id: string | null;
    readonly retained_evidence_id: string | null;
}
export interface SignatureFacts {
    readonly schemes: Record<string, unknown>;
    readonly signer_count: number | null;
    readonly signer_certificate_sha256: readonly string[];
    readonly verified: false;
    readonly evidence_id: string | null;
    readonly limitations: readonly string[];
}
export interface ProjectionFacts {
    readonly nativeLibraries: readonly string[];
    readonly dexEntries: readonly string[];
    readonly runtimeFamilies: readonly string[];
    readonly signingEntries: readonly string[];
    readonly resourceEntries: readonly string[];
    readonly bridgeCandidates: number | null;
    readonly evidenceId: string;
}
export interface ResourceFacts {
    readonly status: string;
    readonly string_count: number | null;
    readonly table_count: number | null;
    readonly locales: readonly string[];
    readonly sample_strings: readonly {
        name: string | null;
        value: string | null;
        locale: string | null;
    }[];
    readonly evidence_id: string | null;
    readonly limitations: readonly string[];
}
export interface NativeFacts {
    readonly declarations: number | null;
    readonly libraries: number | null;
    readonly candidates: number | null;
    readonly bindings: number | null;
    readonly library_names: readonly string[];
    readonly native_libraries_from_inventory: readonly string[];
    readonly dex_entries: readonly string[];
    readonly runtime_families: readonly string[];
    readonly evidence_ids: readonly string[];
    readonly limitations: readonly string[];
}
export interface FlutterFacts {
    readonly detected: boolean;
    readonly abis: readonly string[];
    readonly coverage: string | null;
    readonly evidence_id: string | null;
}
export interface ClassInspection {
    readonly class_name: string;
    readonly methods: readonly {
        readonly name: string;
        readonly reported_signature: string;
        readonly overload_index: number | null;
        readonly is_constructor: boolean;
        readonly dex_descriptor: string | null;
    }[];
    readonly fields: readonly {
        readonly name: string;
        readonly type: string;
        readonly static_value: string | null;
    }[];
    readonly inner_classes: readonly string[];
    readonly method_count: number | null;
    readonly evidence_id: string;
    readonly retained_evidence_id: string | null;
    readonly limitations: readonly string[];
}
export interface MethodInspection {
    readonly class_name: string;
    readonly method_name: string;
    readonly overload_index: number | null;
    readonly reported_signature: string | null;
    readonly representation: string | null;
    readonly body_status: string | null;
    readonly source_excerpt: string;
    readonly evidence_id: string;
    readonly retained_evidence_id: string | null;
    readonly limitations: readonly string[];
}
export interface ReferenceTrace {
    readonly class_name: string;
    readonly method_name: string | null;
    readonly overload_index: number | null;
    readonly total: number;
    readonly references: readonly {
        readonly name: string;
        readonly containing_class: string;
        readonly reported_full_name: string;
        readonly kind: string;
        readonly source_selector: Record<string, unknown> | null;
    }[];
    readonly evidence_id: string;
    readonly retained_evidence_id: string | null;
    readonly limitations: readonly string[];
}
export interface FeatureCandidate {
    readonly class_name: string;
    readonly score: number;
    readonly matched_terms: readonly string[];
    readonly method_names: readonly string[];
    readonly evidence_id: string | null;
    readonly inspected: boolean;
}
export interface FeatureAnalysis {
    readonly feature_id: string;
    readonly query: string;
    readonly summary: string;
    readonly status: "supported" | "weak" | "unknown";
    readonly candidates: readonly FeatureCandidate[];
    readonly observations: readonly string[];
    readonly method_evidence: readonly string[];
    readonly evidence_refs: readonly string[];
    readonly limitations: readonly string[];
    readonly next_investigations: readonly string[];
}
export interface WorkflowTrace {
    readonly workflow_id: string;
    readonly entry: string;
    readonly target_class: string;
    readonly target_method: string | null;
    readonly status: "traced" | "partial" | "no-static-callers" | "unknown-target";
    readonly max_depth: number;
    readonly max_nodes: number;
    readonly truncated: boolean;
    readonly nodes: readonly GraphNode[];
    readonly edges: readonly GraphEdge[];
    readonly evidence_refs: readonly string[];
    readonly limitations: readonly string[];
}
export interface PlanStep {
    readonly id: string;
    readonly label: string;
    readonly status: "pending" | "running" | "complete" | "skipped" | "failed" | "partial";
    readonly detail: string | null;
    readonly evidence_ids: readonly string[];
    readonly duration_ms: number | null;
}
export interface ReaderDiagnostic {
    readonly code: string;
    readonly message: string;
    readonly tool: string | null;
    readonly retryable: boolean;
    readonly remediation: string | null;
    readonly details?: Record<string, unknown>;
}
export interface ApkIdentity {
    readonly caller_path: string;
    readonly resolved_path: string;
    readonly filename: string;
    readonly bytes: number;
    readonly sha256: string;
}
export interface ReaSessionSummary {
    readonly server_name: string;
    readonly server_version: string;
    readonly tool_count: number;
    readonly tested_version: string;
    readonly evidence_recorded: number;
}
export interface AnalysisRecord {
    readonly report_schema_version: "1.0";
    readonly analysis_id: string;
    readonly created_at: string;
    readonly updated_at: string;
    readonly status: AnalysisStatus;
    readonly profile: "quick" | "deep";
    readonly question: string | null;
    readonly apk: ApkIdentity;
    readonly upstream_target_sha256: string | null;
    readonly target_digest_matches: boolean | null;
    readonly static_only: true;
    readonly authorization_acknowledged: true;
    readonly rea: ReaSessionSummary;
    readonly package: PackageFacts | null;
    readonly components: readonly ComponentRecord[];
    readonly components_coverage: {
        readonly status: CoverageStatus;
        readonly returned: number;
        readonly total: number | null;
        readonly note: string;
    };
    readonly signature: SignatureFacts | null;
    readonly resources: ResourceFacts | null;
    readonly native: NativeFacts | null;
    readonly flutter: FlutterFacts | null;
    readonly projection: ProjectionFacts | null;
    readonly classes: readonly ClassInspection[];
    readonly methods: readonly MethodInspection[];
    readonly traces: readonly ReferenceTrace[];
    readonly features: readonly FeatureAnalysis[];
    readonly workflows: readonly WorkflowTrace[];
    readonly observations: readonly ReaderObservation[];
    readonly findings: readonly Finding[];
    readonly graph: Graph;
    readonly evidence: readonly EvidenceRef[];
    readonly evidence_truncated: number;
    readonly limitations: readonly string[];
    readonly unknowns: readonly string[];
    readonly next_investigations: readonly string[];
    readonly diagnostics: readonly ReaderDiagnostic[];
    readonly plan: readonly PlanStep[];
}
