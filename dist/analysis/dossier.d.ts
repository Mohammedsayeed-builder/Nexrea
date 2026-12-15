import type { AnalysisRecord, ComponentRecord, EvidenceRef, FeatureAnalysis, Finding, ReaderDiagnostic, ReaderObservation, WorkflowTrace } from "./types.js";
export interface Dossier {
    readonly report_schema_version: "1.0";
    readonly generated_at: string;
    readonly generator: {
        readonly name: string;
        readonly version: string;
        readonly static_only: true;
    };
    readonly analysis_id: string;
    readonly status: AnalysisRecord["status"];
    readonly profile: AnalysisRecord["profile"];
    readonly question: string | null;
    readonly target: {
        readonly filename: string;
        readonly path: string;
        readonly bytes: number;
        readonly sha256: string;
        readonly upstream_sha256: string | null;
        readonly digest_matches: boolean | null;
    };
    readonly rea: AnalysisRecord["rea"];
    readonly package: Record<string, unknown> | null;
    readonly counts: Record<string, number>;
    readonly coverage: Record<string, unknown>;
    readonly findings: {
        readonly counts: Record<string, number>;
        readonly items: readonly Finding[];
    };
    readonly observations: readonly ReaderObservation[];
    readonly features: readonly FeatureAnalysis[];
    readonly workflows: readonly WorkflowTrace[];
    readonly components: {
        readonly coverage: AnalysisRecord["components_coverage"];
        readonly exported_count: number;
        readonly exported_without_permission: number;
        readonly sample: readonly ComponentRecord[];
    };
    readonly permissions: readonly string[];
    readonly resources: Record<string, unknown> | null;
    readonly signing: Record<string, unknown> | null;
    readonly native: Record<string, unknown> | null;
    readonly graph: Record<string, unknown>;
    readonly evidence: {
        readonly stored: number;
        readonly truncated: number;
        readonly items: readonly EvidenceRef[];
    };
    readonly limitations: readonly string[];
    readonly unknowns: readonly string[];
    readonly next_investigations: readonly string[];
    readonly diagnostics: readonly ReaderDiagnostic[];
    readonly plan: AnalysisRecord["plan"];
    readonly integrity: Record<string, unknown>;
    readonly disclaimer: string;
}
export declare function buildDossier(record: AnalysisRecord): Dossier;
export interface DossierOverview {
    readonly report_schema_version: "1.0";
    readonly generated_at: string;
    readonly generator: Dossier["generator"];
    readonly analysis_id: string;
    readonly status: Dossier["status"];
    readonly profile: Dossier["profile"];
    readonly question: string | null;
    readonly target: Dossier["target"];
    readonly rea: Dossier["rea"];
    readonly package: Dossier["package"];
    readonly counts: Dossier["counts"];
    readonly coverage: Dossier["coverage"];
    readonly findings: {
        readonly counts: Record<string, number>;
        readonly top: readonly {
            readonly finding_id: string;
            readonly category: Finding["category"];
            readonly title: string;
            readonly statement: string;
            readonly kind: Finding["kind"];
            readonly confidence: Finding["confidence"];
            readonly review_priority: Finding["review_priority"];
            readonly evidence_refs: readonly string[];
            readonly limitations: readonly string[];
        }[];
    };
    readonly observations: readonly {
        readonly observation_id: string;
        readonly kind: ReaderObservation["kind"];
        readonly statement: string;
        readonly confidence: ReaderObservation["confidence"];
        readonly evidence_refs: readonly string[];
        readonly reasoning_summary: string;
        readonly limitations: readonly string[];
    }[];
    readonly features: readonly {
        readonly feature_id: string;
        readonly query: string;
        readonly status: string;
        readonly summary: string;
        readonly candidate_count: number;
        readonly candidate_names: readonly string[];
        readonly evidence_refs: readonly string[];
    }[];
    readonly workflows: readonly {
        readonly workflow_id: string;
        readonly target_class: string;
        readonly target_method: string | null;
        readonly status: string;
        readonly max_depth: number;
        readonly max_nodes: number;
        readonly truncated: boolean;
        readonly node_count: number;
        readonly edge_count: number;
        readonly evidence_refs: readonly string[];
    }[];
    readonly components: {
        readonly coverage: Dossier["components"]["coverage"];
        readonly exported_count: number;
        readonly exported_without_permission: number;
        readonly sample: readonly {
            readonly kind: string;
            readonly name: string;
            readonly exported: boolean | null;
            readonly exported_default: boolean | null;
            readonly permission: string | null;
            readonly authorities: readonly string[] | null;
            readonly actions: readonly string[];
            readonly intent_filter_count: number | null;
            readonly declaration_coverage: string | null;
            readonly evidence_id: string | null;
        }[];
        readonly note: string;
    };
    readonly permissions: readonly string[];
    readonly resources: Dossier["resources"];
    readonly signing: Dossier["signing"];
    readonly native: Dossier["native"];
    readonly graph: Dossier["graph"];
    readonly evidence: {
        readonly stored: number;
        readonly truncated: number;
        readonly by_tool: Record<string, number>;
        readonly sample: readonly {
            readonly evidence_id: string;
            readonly upstream_tool: string;
            readonly provider: string | null;
            readonly confidence: string | null;
            readonly subject_sha256: string | null;
            readonly parent_evidence_id: string | null;
        }[];
        readonly integrity: Record<string, unknown>;
    };
    readonly limitations: readonly string[];
    readonly unknowns: readonly string[];
    readonly next_investigations: readonly string[];
    readonly diagnostics: readonly ReaderDiagnostic[];
    readonly plan: readonly {
        readonly id: string;
        readonly label: string;
        readonly status: string;
        readonly detail: string | null;
        readonly evidence_count: number;
        readonly duration_ms: number | null;
    }[];
    readonly integrity: Record<string, unknown>;
    readonly disclaimer: string;
    readonly overview_note: string;
}
/**
 * Summary-first dossier used for MCP responses. The full evidence index and
 * finding text stay in the persisted JSON/Markdown report; this projection
 * keeps identity, coverage, representative provenance and every caveat.
 */
export declare function buildDossierOverview(dossier: Dossier): DossierOverview;
export declare function renderMarkdown(record: AnalysisRecord, dossier: Dossier): string;
