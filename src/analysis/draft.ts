import { config, type ReaderConfig } from "../config.js";
import type { ReaCatalog } from "../rea/client.js";
import { newId } from "../util/hash.js";
import { evidenceRef, type ParsedEvidence } from "./ingest.js";
import type {
  AnalysisRecord,
  AnalysisStatus,
  ApkIdentity,
  ClassInspection,
  ComponentRecord,
  EvidenceRef,
  FeatureAnalysis,
  Finding,
  FlutterFacts,
  Graph,
  MethodInspection,
  NativeFacts,
  PackageFacts,
  PlanStep,
  ProjectionFacts,
  ReaderDiagnostic,
  ReaderObservation,
  ReferenceTrace,
  ResourceFacts,
  SignatureFacts,
  WorkflowTrace,
} from "./types.js";

export interface AnalyzeOptions {
  readonly profile: "quick" | "deep";
  readonly question: string | null;
  readonly include_resources: boolean;
  readonly include_signature: boolean;
  readonly include_native: boolean;
  readonly include_flutter: boolean;
  readonly include_graph: boolean;
  readonly include_jni: boolean;
  readonly max_components: number;
  readonly max_inspected_classes: number;
  readonly max_inspected_methods: number;
}

export const EMPTY_GRAPH: Graph = {
  nodes: [],
  edges: [],
  truncated_nodes: 0,
  truncated_edges: 0,
};

export class AnalysisDraft {
  readonly analysis_id: string;
  readonly created_at: string;
  updated_at: string;
  status: AnalysisStatus = "running";
  readonly profile: "quick" | "deep";
  readonly question: string | null;
  readonly apk: ApkIdentity;
  upstream_target_sha256: string | null = null;
  target_digest_matches: boolean | null = null;
  readonly static_only = true;
  readonly authorization_acknowledged = true;
  readonly rea: {
    server_name: string;
    server_version: string;
    tool_count: number;
    tested_version: string;
    evidence_recorded: number;
  };
  package: PackageFacts | null = null;
  components: ComponentRecord[] = [];
  components_coverage: AnalysisRecord["components_coverage"] = {
    status: "unknown",
    returned: 0,
    total: null,
    note: "Not requested.",
  };
  signature: SignatureFacts | null = null;
  resources: ResourceFacts | null = null;
  native: NativeFacts | null = null;
  flutter: FlutterFacts | null = null;
  projection: ProjectionFacts | null = null;
  classes: ClassInspection[] = [];
  methods: MethodInspection[] = [];
  traces: ReferenceTrace[] = [];
  features: FeatureAnalysis[] = [];
  workflows: WorkflowTrace[] = [];
  observations: ReaderObservation[] = [];
  findings: Finding[] = [];
  graph: Graph = EMPTY_GRAPH;
  evidence: EvidenceRef[] = [];
  evidence_truncated = 0;
  limitations: string[] = [];
  unknowns: string[] = [];
  next_investigations: string[] = [];
  diagnostics: ReaderDiagnostic[] = [];
  plan: PlanStep[] = [];
  readonly #config: ReaderConfig;
  readonly #evidenceIds = new Set<string>();

  constructor(options: {
    identity: ApkIdentity;
    catalog: ReaCatalog;
    profile: "quick" | "deep";
    question: string | null;
    config?: ReaderConfig;
    record?: AnalysisRecord;
  }) {
    this.#config = options.config ?? config;
    const record = options.record;
    this.analysis_id = record?.analysis_id ?? newId("reaforge");
    this.created_at = record?.created_at ?? new Date().toISOString();
    this.updated_at = record?.updated_at ?? this.created_at;
    this.profile = record?.profile ?? options.profile;
    this.question = record?.question ?? options.question;
    this.apk = record?.apk ?? options.identity;
    this.rea = record?.rea
      ? { ...record.rea }
      : {
          server_name: options.catalog.server.name,
          server_version: options.catalog.server.version,
          tool_count: options.catalog.tool_count,
          tested_version: "7.1.0",
          evidence_recorded: 0,
        };
    if (record !== undefined) {
      this.status = record.status;
      this.upstream_target_sha256 = record.upstream_target_sha256;
      this.target_digest_matches = record.target_digest_matches;
      this.package = record.package;
      this.components = [...record.components];
      this.components_coverage = record.components_coverage;
      this.signature = record.signature;
      this.resources = record.resources;
      this.native = record.native;
      this.flutter = record.flutter;
      this.projection = record.projection;
      this.classes = [...record.classes];
      this.methods = [...record.methods];
      this.traces = [...record.traces];
      this.features = [...record.features];
      this.workflows = [...record.workflows];
      this.observations = [...record.observations];
      this.findings = [...record.findings];
      this.graph = record.graph;
      this.evidence = [...record.evidence];
      this.evidence_truncated = record.evidence_truncated;
      this.limitations = [...record.limitations];
      this.unknowns = [...record.unknowns];
      this.next_investigations = [...record.next_investigations];
      this.diagnostics = [...record.diagnostics];
      this.plan = [...record.plan];
      for (const ref of record.evidence) this.#evidenceIds.add(ref.evidence_id);
    }
  }

  addPlanStep(id: string, label: string): void {
    this.plan.push({
      id,
      label,
      status: "pending",
      detail: null,
      evidence_ids: [],
      duration_ms: null,
    });
  }

  setPlanStep(
    id: string,
    status: PlanStep["status"],
    detail: string | null,
    evidenceIds: readonly string[] = [],
    durationMs: number | null = null,
  ): void {
    const index = this.plan.findIndex((step) => step.id === id);
    if (index < 0) return;
    const existing = this.plan[index] as PlanStep;
    this.plan[index] = {
      ...existing,
      status,
      detail,
      evidence_ids: [...new Set(evidenceIds)].slice(0, 20),
      duration_ms: durationMs,
    };
  }

  addEvidence(parsed: ParsedEvidence, catalog: ReaCatalog, tool: string): string {
    const id = parsed.evidenceId;
    if (parsed.targetSha256 !== null) {
      this.upstream_target_sha256 ??= parsed.targetSha256;
      this.target_digest_matches = parsed.targetSha256 === this.apk.sha256;
      if (this.target_digest_matches === false) {
        return id;
      }
    }
    if (this.#evidenceIds.has(id)) return id;
    if (this.evidence.length >= this.#config.maxStoredEvidence) {
      this.evidence_truncated += 1;
      this.#evidenceIds.add(id);
      return id;
    }
    this.#evidenceIds.add(id);
    this.evidence.push(evidenceRef(parsed, catalog, tool));
    this.rea.evidence_recorded = this.evidence.length;
    return id;
  }

  addDiagnostic(diagnostic: ReaderDiagnostic): void {
    if (
      this.diagnostics.some(
        (existing) =>
          existing.code === diagnostic.code &&
          existing.message === diagnostic.message &&
          existing.tool === diagnostic.tool,
      )
    ) {
      return;
    }
    this.diagnostics.push(diagnostic);
  }

  addClass(inspection: ClassInspection): void {
    const existing = this.classes.findIndex(
      (item) => item.class_name === inspection.class_name,
    );
    if (existing >= 0) {
      const previous = this.classes[existing] as ClassInspection;
      if (previous.methods.length === 0 && inspection.methods.length > 0) {
        this.classes[existing] = inspection;
      }
      return;
    }
    this.classes.push(inspection);
  }

  addMethod(inspection: MethodInspection): void {
    const key = `${inspection.class_name}#${inspection.method_name}#${inspection.overload_index ?? -1}`;
    if (
      this.methods.some(
        (item) =>
          `${item.class_name}#${item.method_name}#${item.overload_index ?? -1}` === key,
      )
    ) {
      return;
    }
    this.methods.push(inspection);
  }

  addTrace(trace: ReferenceTrace): void {
    if (this.traces.some((item) => item.evidence_id === trace.evidence_id)) return;
    this.traces.push(trace);
  }

  addFeature(feature: FeatureAnalysis): void {
    const index = this.features.findIndex(
      (item) => item.query.toLowerCase() === feature.query.toLowerCase(),
    );
    if (index >= 0) this.features[index] = feature;
    else this.features.push(feature);
  }

  addWorkflow(workflow: WorkflowTrace): void {
    if (this.workflows.some((item) => item.workflow_id === workflow.workflow_id)) return;
    this.workflows.push(workflow);
  }

  touch(): void {
    this.updated_at = new Date().toISOString();
  }

  toRecord(): AnalysisRecord {
    this.touch();
    return {
      report_schema_version: "1.0",
      analysis_id: this.analysis_id,
      created_at: this.created_at,
      updated_at: this.updated_at,
      status: this.status,
      profile: this.profile,
      question: this.question,
      apk: this.apk,
      upstream_target_sha256: this.upstream_target_sha256,
      target_digest_matches: this.target_digest_matches,
      static_only: true,
      authorization_acknowledged: true,
      rea: this.rea,
      package: this.package,
      components: this.components,
      components_coverage: this.components_coverage,
      signature: this.signature,
      resources: this.resources,
      native: this.native,
      flutter: this.flutter,
      projection: this.projection,
      classes: this.classes,
      methods: this.methods,
      traces: this.traces,
      features: this.features,
      workflows: this.workflows,
      observations: this.observations,
      findings: this.findings,
      graph: this.graph,
      evidence: this.evidence,
      evidence_truncated: this.evidence_truncated,
      limitations: this.limitations,
      unknowns: this.unknowns,
      next_investigations: this.next_investigations,
      diagnostics: this.diagnostics,
      plan: this.plan,
    };
  }
}
