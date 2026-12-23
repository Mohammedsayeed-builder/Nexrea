import { isRecord, oneLine } from "../util/text.js";
import { READER_NAME, READER_VERSION } from "../version.js";
import type {
  AnalysisRecord,
  ComponentRecord,
  EvidenceRef,
  FeatureAnalysis,
  Finding,
  ReaderDiagnostic,
  ReaderObservation,
  WorkflowTrace,
} from "./types.js";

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

const integrityOf = (record: AnalysisRecord): Record<string, unknown> => {
  const known = new Set(record.evidence.map((item) => item.evidence_id));
  const referenced = new Set<string>();
  const consider = (ids: readonly string[]): void => {
    for (const id of ids) if (id.startsWith("ev_")) referenced.add(id);
  };
  for (const finding of record.findings) consider(finding.evidence_refs);
  for (const observation of record.observations) consider(observation.evidence_refs);
  for (const feature of record.features) consider(feature.evidence_refs);
  for (const workflow of record.workflows) consider(workflow.evidence_refs);
  for (const trace of record.traces) consider([trace.evidence_id]);
  for (const node of record.graph.nodes) consider(node.evidence_refs);
  for (const edge of record.graph.edges) consider(edge.evidence_refs);
  const unresolved = [...referenced].filter((id) => !known.has(id));
  return {
    referenced_evidence_count: referenced.size,
    stored_evidence_count: known.size,
    unresolved_evidence_count: unresolved.length,
    unresolved_evidence_refs: unresolved.slice(0, 50),
  };
};

const isExported = (component: ComponentRecord): boolean =>
  component.exported === true ||
  (component.exported === null && component.exported_default === true);

export function buildDossier(record: AnalysisRecord): Dossier {
  const exported = record.components.filter(isExported);
  const exportedWithoutPermission = exported.filter(
    (component) => component.permission === null && component.permission_source !== "declared",
  );
  const findings = [...record.findings].sort((left, right) => {
    const rank = { high: 0, medium: 1, low: 2 } as const;
    return rank[left.review_priority] - rank[right.review_priority] || left.title.localeCompare(right.title);
  });
  const observations = record.observations.slice(0, 50);
  const features = record.features.slice(0, 20);
  const workflows = record.workflows.slice(0, 10);
  return {
    report_schema_version: "1.0",
    generated_at: new Date().toISOString(),
    generator: {
      name: READER_NAME,
      version: READER_VERSION,
      static_only: true,
    },
    analysis_id: record.analysis_id,
    status: record.status,
    profile: record.profile,
    question: record.question,
    target: {
      filename: record.apk.filename,
      path: record.apk.resolved_path,
      bytes: record.apk.bytes,
      sha256: record.apk.sha256,
      upstream_sha256: record.upstream_target_sha256,
      digest_matches: record.target_digest_matches,
    },
    rea: record.rea,
    package:
      record.package === null
        ? null
        : {
            package_name: record.package.package_name,
            version_name: record.package.version_name,
            version_code: record.package.version_code,
            min_sdk: record.package.min_sdk,
            target_sdk: record.package.target_sdk,
            class_count: record.package.class_count,
            resource_count: record.package.resource_count,
            component_counts: record.package.component_counts,
            permission_count: record.package.permissions.length,
            manifest_status: record.package.manifest_status,
            manifest_bytes: record.package.manifest_bytes,
            engine: record.package.engine,
          },
    counts: {
      components: record.components.length,
      exported_components: exported.length,
      classes_inspected: record.classes.length,
      methods_inspected: record.methods.length,
      traces: record.traces.length,
      features: record.features.length,
      workflows: record.workflows.length,
      findings: record.findings.length,
      observations: record.observations.length,
      evidence: record.evidence.length,
      graph_nodes: record.graph.nodes.length,
      graph_edges: record.graph.edges.length,
    },
    coverage: {
      components: record.components_coverage,
      signature:
        record.signature === null
          ? "not-inspected"
          : "static-structure-only; not cryptographically verified",
      resources: record.resources === null ? "not-decoded" : record.resources.status,
      native: record.native === null ? "not-inspected" : "structure-and-binding-facts-only",
      flutter:
        record.flutter === null
          ? "not-inspected"
          : record.flutter.detected
            ? "detected"
            : "not-detected",
      projection: record.projection === null ? "not-projected" : "projected",
      graph_truncated: {
        nodes: record.graph.truncated_nodes,
        edges: record.graph.truncated_edges,
      },
      evidence_truncated: record.evidence_truncated,
    },
    findings: {
      counts: {
        total: record.findings.length,
        high: record.findings.filter((item) => item.review_priority === "high").length,
        medium: record.findings.filter((item) => item.review_priority === "medium").length,
        low: record.findings.filter((item) => item.review_priority === "low").length,
        facts: record.findings.filter((item) => item.kind === "fact").length,
        derivations: record.findings.filter((item) => item.kind === "derivation").length,
        hypotheses: record.findings.filter((item) => item.kind === "hypothesis").length,
        unknowns: record.findings.filter((item) => item.kind === "unknown").length,
      },
      items: findings.slice(0, 30),
    },
    observations,
    features,
    workflows,
    components: {
      coverage: record.components_coverage,
      exported_count: exported.length,
      exported_without_permission: exportedWithoutPermission.length,
      sample: record.components.slice(0, 20),
    },
    permissions: record.package?.permissions.slice(0, 100) ?? [],
    resources:
      record.resources === null
        ? null
        : {
            status: record.resources.status,
            string_count: record.resources.string_count,
            table_count: record.resources.table_count,
            locales: record.resources.locales,
            sample_strings: record.resources.sample_strings.slice(0, 25),
            evidence_id: record.resources.evidence_id,
            limitations: record.resources.limitations,
          },
    signing:
      record.signature === null
        ? null
        : {
            schemes: record.signature.schemes,
            signer_count: record.signature.signer_count,
            signer_certificate_sha256: record.signature.signer_certificate_sha256,
            verified: false,
            evidence_id: record.signature.evidence_id,
            limitations: record.signature.limitations,
          },
    native:
      record.native === null
        ? null
        : {
            declarations: record.native.declarations,
            libraries: record.native.libraries,
            candidates: record.native.candidates,
            bindings: record.native.bindings,
            library_names: record.native.library_names.slice(0, 50),
            native_libraries_from_inventory:
              record.native.native_libraries_from_inventory.slice(0, 50),
            dex_entries: record.native.dex_entries,
            runtime_families: record.native.runtime_families,
            evidence_ids: record.native.evidence_ids,
            limitations: record.native.limitations,
          },
    graph: {
      nodes: record.graph.nodes.length,
      edges: record.graph.edges.length,
      truncated_nodes: record.graph.truncated_nodes,
      truncated_edges: record.graph.truncated_edges,
      node_types: [...new Set(record.graph.nodes.map((node) => node.type))],
      edge_kinds: [...new Set(record.graph.edges.map((edge) => edge.kind))],
    },
    evidence: {
      stored: record.evidence.length,
      truncated: record.evidence_truncated,
      items: record.evidence.slice(0, 100),
    },
    limitations: record.limitations.slice(0, 40),
    unknowns: record.unknowns.slice(0, 40),
    next_investigations: record.next_investigations.slice(0, 40),
    diagnostics: record.diagnostics.slice(0, 40),
    plan: record.plan,
    integrity: integrityOf(record),
    disclaimer:
      "This report describes static evidence only. The APK was not executed, no device was contacted, and no runtime, network or user-visible behavior is established. Findings are review aids, not vulnerability or malware verdicts. Evidence IDs belong to the upstream REA session that produced them.",
  };
}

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
export function buildDossierOverview(dossier: Dossier): DossierOverview {
  const byTool: Record<string, number> = {};
  for (const item of dossier.evidence.items) {
    byTool[item.upstream_tool] = (byTool[item.upstream_tool] ?? 0) + 1;
  }
  return {
    report_schema_version: dossier.report_schema_version,
    generated_at: dossier.generated_at,
    generator: dossier.generator,
    analysis_id: dossier.analysis_id,
    status: dossier.status,
    profile: dossier.profile,
    question: dossier.question,
    target: dossier.target,
    rea: dossier.rea,
    package: dossier.package,
    counts: dossier.counts,
    coverage: dossier.coverage,
    findings: {
      counts: dossier.findings.counts,
      top: dossier.findings.items.slice(0, 4).map((finding) => ({
        finding_id: finding.finding_id,
        category: finding.category,
        title: oneLine(finding.title, 160),
        statement: oneLine(finding.statement, 420),
        kind: finding.kind,
        confidence: finding.confidence,
        review_priority: finding.review_priority,
        evidence_refs: finding.evidence_refs.slice(0, 5),
        limitations: finding.limitations.slice(0, 2).map((item) => oneLine(item, 240)),
      })),
    },
    observations: dossier.observations.slice(0, 5).map((observation) => ({
      observation_id: observation.observation_id,
      kind: observation.kind,
      statement: oneLine(observation.statement, 340),
      confidence: observation.confidence,
      evidence_refs: observation.evidence_refs.slice(0, 4),
      reasoning_summary: oneLine(observation.reasoning_summary, 240),
      limitations: observation.limitations.slice(0, 2).map((item) => oneLine(item, 220)),
    })),
    features: dossier.features.slice(0, 6).map((feature) => ({
      feature_id: feature.feature_id,
      query: feature.query,
      status: feature.status,
      summary: oneLine(feature.summary, 600),
      candidate_count: feature.candidates.length,
      candidate_names: feature.candidates.slice(0, 6).map((candidate) => candidate.class_name),
      evidence_refs: feature.evidence_refs.slice(0, 6),
    })),
    workflows: dossier.workflows.slice(0, 5).map((workflow) => ({
      workflow_id: workflow.workflow_id,
      target_class: workflow.target_class,
      target_method: workflow.target_method,
      status: workflow.status,
      max_depth: workflow.max_depth,
      max_nodes: workflow.max_nodes,
      truncated: workflow.truncated,
      node_count: workflow.nodes.length,
      edge_count: workflow.edges.length,
      evidence_refs: workflow.evidence_refs.slice(0, 8),
    })),
    components: {
      coverage: dossier.components.coverage,
      exported_count: dossier.components.exported_count,
      exported_without_permission: dossier.components.exported_without_permission,
      sample: dossier.components.sample.slice(0, 5).map((component) => ({
        kind: component.kind,
        name: component.name,
        exported: component.exported,
        exported_default: component.exported_default,
        permission: component.permission,
        authorities: component.authorities?.slice(0, 5) ?? null,
        actions: component.actions.slice(0, 5),
        intent_filter_count: component.intent_filter_count,
        declaration_coverage: component.declaration_coverage,
        evidence_id: component.evidence_id,
      })),
      note: "Sample only. Use nexrea_components for the complete pageable component projection.",
    },
    permissions: dossier.permissions.slice(0, 100),
    resources:
      dossier.resources === null
        ? null
        : {
            ...dossier.resources,
            locales: dossier.resources.locales,
            sample_strings:
              (dossier.resources.sample_strings as readonly unknown[] | undefined)?.slice(0, 4) ?? [],
            limitations:
              (dossier.resources.limitations as readonly string[] | undefined)
                ?.slice(0, 2)
                .map((item) => oneLine(item, 240)) ?? [],
          },
    signing:
      dossier.signing === null
        ? null
        : {
            ...dossier.signing,
            limitations:
              (dossier.signing.limitations as readonly string[] | undefined)
                ?.slice(0, 3)
                .map((item) => oneLine(item, 350)) ?? [],
          },
    native: dossier.native,
    graph: dossier.graph,
    evidence: {
      stored: dossier.evidence.stored,
      truncated: dossier.evidence.truncated,
      by_tool: byTool,
      sample: dossier.evidence.items.slice(0, 8).map((item) => ({
        evidence_id: item.evidence_id,
        upstream_tool: item.upstream_tool,
        provider: item.provider,
        confidence: item.confidence,
        subject_sha256: item.subject_sha256,
        parent_evidence_id: item.parent_evidence_id,
      })),
      integrity: dossier.integrity,
    },
    limitations: dossier.limitations.slice(0, 15),
    unknowns: dossier.unknowns.slice(0, 10),
    next_investigations: dossier.next_investigations.slice(0, 10),
    diagnostics: dossier.diagnostics.slice(0, 10).map((diagnostic) => {
      const { details: _details, ...compact } = diagnostic;
      return compact;
    }),
    plan: dossier.plan.map((step) => ({
      id: step.id,
      label: step.label,
      status: step.status,
      detail: step.detail === null ? null : oneLine(step.detail, 120),
      evidence_count: step.evidence_ids.length,
      duration_ms: step.duration_ms,
    })),
    integrity: dossier.integrity,
    disclaimer: dossier.disclaimer,
    overview_note:
      "Summary-first dossier overview. Use nexrea_components, nexrea_findings, nexrea_evidence, nexrea_graph or nexrea_report with format=json for the full persisted evidence.",
  };
}

const escapeCell = (value: unknown): string =>
  String(value ?? "—")
    .replace(/\|/gu, "\\|")
    .replace(/\r?\n/gu, " ");

const bulletList = (items: readonly string[], empty: string, max = 20): string =>
  items.length === 0
    ? `_${empty}_`
    : items.slice(0, max).map((item) => `- ${item}`).join("\n");

const codeList = (items: readonly string[], empty: string, max = 30): string =>
  items.length === 0
    ? `_${empty}_`
    : items.slice(0, max).map((item) => `- \`${item}\``).join("\n");

export function renderMarkdown(record: AnalysisRecord, dossier: Dossier): string {
  const lines: string[] = [];
  lines.push(`# APK Understanding Dossier — ${record.apk.filename}`);
  lines.push("");
  lines.push(
    `> **Static only.** Generated ${dossier.generated_at} by ${dossier.generator.name} ${dossier.generator.version}. The APK was not executed and no device was contacted.`,
  );
  lines.push("");
  lines.push("## Analysis identity");
  lines.push("");
  lines.push("| Field | Value |");
  lines.push("| --- | --- |");
  lines.push(`| Analysis ID | \`${record.analysis_id}\` |`);
  lines.push(`| Status | ${record.status} |`);
  lines.push(`| Profile | ${record.profile} |`);
  lines.push(`| Question | ${escapeCell(record.question ?? "—")} |`);
  lines.push(`| Created | ${record.created_at} |`);
  lines.push(`| Updated | ${record.updated_at} |`);
  lines.push(`| REA server | ${escapeCell(record.rea.server_name)} ${escapeCell(record.rea.server_version)} (${record.rea.tool_count} tools) |`);
  lines.push("");
  lines.push("## Target");
  lines.push("");
  lines.push("| Field | Value |");
  lines.push("| --- | --- |");
  lines.push(`| File | ${escapeCell(record.apk.filename)} |`);
  lines.push(`| Path | \`${escapeCell(record.apk.resolved_path)}\` |`);
  lines.push(`| Bytes | ${record.apk.bytes} |`);
  lines.push(`| SHA-256 | \`${record.apk.sha256}\` |`);
  lines.push(`| Upstream SHA-256 | ${record.upstream_target_sha256 === null ? "—" : `\`${record.upstream_target_sha256}\``} |`);
  lines.push(`| Digest match | ${record.target_digest_matches === null ? "unknown" : String(record.target_digest_matches)} |`);
  lines.push("");
  if (record.package !== null) {
    lines.push("## Package facts");
    lines.push("");
    lines.push("| Field | Value |");
    lines.push("| --- | --- |");
    lines.push(`| Package | \`${escapeCell(record.package.package_name)}\` |`);
    lines.push(`| Version | ${escapeCell(record.package.version_name)} (code ${escapeCell(record.package.version_code)}) |`);
    lines.push(`| minSdk / targetSdk | ${escapeCell(record.package.min_sdk)} / ${escapeCell(record.package.target_sdk)} |`);
    lines.push(`| Classes / resources | ${record.package.class_count ?? "unknown"} / ${record.package.resource_count ?? "unknown"} |`);
    lines.push(`| Components | ${record.components.length} projected, ${dossier.components.exported_count} exported |`);
    lines.push("");
  }
  lines.push("## Coverage");
  lines.push("");
  lines.push("| Area | State |");
  lines.push("| --- | --- |");
  for (const [area, state] of Object.entries(dossier.coverage)) {
    lines.push(`| ${escapeCell(area)} | ${escapeCell(typeof state === "object" ? JSON.stringify(state) : state)} |`);
  }
  lines.push("");
  lines.push("## Findings");
  lines.push("");
  lines.push(
    `Total ${dossier.findings.counts.total ?? 0}: ${dossier.findings.counts.high ?? 0} high, ${dossier.findings.counts.medium ?? 0} medium, ${dossier.findings.counts.low ?? 0} low priority. Showing up to 30.`,
  );
  lines.push("");
  if (dossier.findings.items.length === 0) {
    lines.push("_No findings were assembled._");
  } else {
    for (const finding of dossier.findings.items) {
      lines.push(`### ${finding.title}`);
      lines.push("");
      lines.push(
        `**${finding.kind}** · confidence **${finding.confidence}** · review priority **${finding.review_priority}** · category **${finding.category}**`,
      );
      lines.push("");
      lines.push(finding.statement);
      if (finding.evidence_refs.length > 0) {
        lines.push("");
        lines.push(`Evidence: ${finding.evidence_refs.map((id) => `\`${id}\``).join(", ")}`);
      }
      if (finding.limitations.length > 0) {
        lines.push("");
        lines.push("Limitations:");
        for (const limitation of finding.limitations) lines.push(`- ${limitation}`);
      }
      lines.push("");
    }
  }
  lines.push("## Observations");
  lines.push("");
  lines.push(
    dossier.observations.length === 0
      ? "_No observations._"
      : dossier.observations
          .slice(0, 30)
          .map(
            (observation) =>
              `- **${observation.kind}/${observation.confidence}** ${observation.statement}${observation.evidence_refs.length === 0 ? "" : ` Evidence: ${observation.evidence_refs.map((id) => `\`${id}\``).join(", ")}`}`,
          )
          .join("\n"),
  );
  lines.push("");
  lines.push("## Feature investigations");
  lines.push("");
  if (dossier.features.length === 0) {
    lines.push("_No feature question was investigated._");
  } else {
    for (const feature of dossier.features) {
      lines.push(`### ${feature.query} — ${feature.status}`);
      lines.push("");
      lines.push(feature.summary);
      lines.push("");
      if (feature.candidates.length > 0) {
        lines.push("| Candidate class | Score | Matched terms |");
        lines.push("| --- | --- | --- |");
        for (const candidate of feature.candidates.slice(0, 15)) {
          lines.push(
            `| \`${escapeCell(candidate.class_name)}\` | ${candidate.score} | ${escapeCell(candidate.matched_terms.join(", "))} |`,
          );
        }
        lines.push("");
      }
      for (const observation of feature.observations) lines.push(`- ${observation}`);
      lines.push("");
    }
  }
  lines.push("## Static workflows");
  lines.push("");
  if (dossier.workflows.length === 0) {
    lines.push("_No bounded workflow trace was requested._");
  } else {
    for (const workflow of dossier.workflows) {
      lines.push(`### ${workflow.entry} — ${workflow.status}`);
      lines.push("");
      lines.push(
        `${workflow.nodes.length} node(s), ${workflow.edges.length} reverse reference edge(s), depth ${workflow.max_depth}, node budget ${workflow.max_nodes}, truncated: ${String(workflow.truncated)}.`,
      );
      lines.push("");
      if (workflow.evidence_refs.length > 0) {
        lines.push(`Evidence: ${workflow.evidence_refs.map((id) => `\`${id}\``).join(", ")}`);
        lines.push("");
      }
    }
  }
  lines.push("## Component surface");
  lines.push("");
  lines.push(dossier.components.coverage.note);
  lines.push("");
  lines.push(
    `${dossier.components.exported_count} declaration(s) appear exported; ${dossier.components.exported_without_permission} carry no component-level permission.`,
  );
  lines.push("");
  if (dossier.components.sample.length > 0) {
    lines.push("| Kind | Name | Exported | Permission |");
    lines.push("| --- | --- | --- | --- |");
    for (const component of dossier.components.sample) {
      const exported =
        component.exported === true ||
        (component.exported === null && component.exported_default === true);
      lines.push(
        `| ${escapeCell(component.kind)} | \`${escapeCell(component.name)}\` | ${exported} | ${escapeCell(component.permission ?? "—")} |`,
      );
    }
    lines.push("");
  }
  lines.push("## Permissions");
  lines.push("");
  lines.push(codeList(dossier.permissions, "No manifest permissions were projected.", 100));
  lines.push("");
  lines.push("## Resources");
  lines.push("");
  if (dossier.resources === null) {
    lines.push("_Resources were not decoded._");
  } else {
    lines.push(
      `Status ${escapeCell(dossier.resources.status)}; ${escapeCell(dossier.resources.string_count)} string entries; ${escapeCell(dossier.resources.table_count)} table(s); ${(dossier.resources.locales as readonly string[] | undefined)?.length ?? 0} locale(s).${typeof dossier.resources.evidence_id === "string" ? ` Evidence: \`${dossier.resources.evidence_id}\`.` : ""}`,
    );
    const samples = dossier.resources.sample_strings as readonly {
      name: string | null;
      value: string | null;
      locale: string | null;
    }[];
    if (samples.length > 0) {
      lines.push("");
      lines.push("| Locale | Name | Value |");
      lines.push("| --- | --- | --- |");
      for (const sample of samples.slice(0, 15)) {
        lines.push(
          `| ${escapeCell(sample.locale)} | ${escapeCell(sample.name)} | ${escapeCell(sample.value)} |`,
        );
      }
    }
  }
  lines.push("");
  lines.push("## Signing");
  lines.push("");
  if (dossier.signing === null) {
    lines.push("_Signing metadata was not inspected._");
  } else {
    lines.push(
      `Declared signers: ${escapeCell(dossier.signing.signer_count)}. Schemes: \`${JSON.stringify(dossier.signing.schemes)}\`.${typeof dossier.signing.evidence_id === "string" ? ` Evidence: \`${dossier.signing.evidence_id}\`.` : ""}`,
    );
    lines.push("");
    lines.push(
      "**No signature, certificate chain, rotation lineage, revocation or authenticity verification was performed.**",
    );
  }
  lines.push("");
  lines.push("## Native / JNI");
  lines.push("");
  if (dossier.native === null) {
    lines.push("_Native/JNI facts were not inspected._");
  } else {
    lines.push(
      `Declarations ${escapeCell(dossier.native.declarations)}; libraries ${escapeCell(dossier.native.libraries)}; candidates ${escapeCell(dossier.native.candidates)}; bindings ${escapeCell(dossier.native.bindings)}.${Array.isArray(dossier.native.evidence_ids) && dossier.native.evidence_ids.length > 0 ? ` Evidence: ${(dossier.native.evidence_ids as readonly string[]).map((id) => `\`${id}\``).join(", ")}.` : ""}`,
    );
    const libraries = [
      ...(dossier.native.library_names as readonly string[] | undefined ?? []),
      ...(dossier.native.native_libraries_from_inventory as readonly string[] | undefined ?? []),
    ];
    if (libraries.length > 0) {
      lines.push("");
      lines.push(codeList([...new Set(libraries)], "No native libraries were projected.", 50));
    }
  }
  lines.push("");
  lines.push("## Evidence index");
  lines.push("");
  lines.push(
    `${dossier.evidence.stored} stored reference(s); ${dossier.evidence.truncated} omitted by the reader index limit. Showing up to 100.`,
  );
  lines.push("");
  if (dossier.evidence.items.length > 0) {
    lines.push("| Evidence ID | Tool | Provider | Subject SHA-256 | Parent |");
    lines.push("| --- | --- | --- | --- | --- |");
    for (const item of dossier.evidence.items) {
      lines.push(
        `| \`${item.evidence_id}\` | ${escapeCell(item.upstream_tool)} | ${escapeCell(item.provider)} | ${item.subject_sha256 === null ? "—" : `\`${item.subject_sha256}\``} | ${item.parent_evidence_id === null ? "—" : `\`${item.parent_evidence_id}\``} |`,
      );
    }
  }
  lines.push("");
  lines.push("## Unknowns");
  lines.push("");
  lines.push(bulletList(dossier.unknowns, "No unknowns were recorded.", 40));
  lines.push("");
  lines.push("## Limitations");
  lines.push("");
  lines.push(bulletList(dossier.limitations, "No limitations were recorded.", 40));
  lines.push("");
  lines.push("## Next investigations");
  lines.push("");
  lines.push(bulletList(dossier.next_investigations, "No next investigations were suggested.", 40));
  lines.push("");
  lines.push("## Diagnostics");
  lines.push("");
  lines.push(
    dossier.diagnostics.length === 0
      ? "_No diagnostics._"
      : dossier.diagnostics
          .map(
            (diagnostic) => {
              const details = diagnostic.details;
              const reason =
                details !== undefined && isRecord(details.diagnostics)
                  ? details.diagnostics.reason
                  : undefined;
              return `- **${diagnostic.code}**${diagnostic.tool === null ? "" : ` (${diagnostic.tool})`}: ${diagnostic.message}${typeof reason === "string" ? ` Reason: ${reason}` : ""}${diagnostic.remediation === null ? "" : ` Remedy: ${diagnostic.remediation}`}`;
            },
          )
          .join("\n"),
  );
  lines.push("");
  lines.push("## Analysis plan");
  lines.push("");
  lines.push("| Step | Status | Detail | Evidence |");
  lines.push("| --- | --- | --- | --- |");
  for (const step of dossier.plan) {
    lines.push(
      `| ${escapeCell(step.label)} | ${step.status} | ${escapeCell(step.detail ?? "—")} | ${escapeCell(step.evidence_ids.join(", "))} |`,
    );
  }
  lines.push("");
  lines.push("## Integrity");
  lines.push("");
  lines.push("```json");
  lines.push(JSON.stringify(dossier.integrity, null, 2));
  lines.push("```");
  lines.push("");
  lines.push("---");
  lines.push("");
  lines.push(dossier.disclaimer);
  lines.push("");
  return lines.join("\n");
}
