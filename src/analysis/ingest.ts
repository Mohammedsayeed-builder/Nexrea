import { ReaderError } from "../errors.js";
import {
  asArray,
  asBoolean,
  asNumber,
  asString,
  isRecord,
  uniqueStrings,
} from "../util/text.js";
import type {
  ClassInspection,
  ComponentRecord,
  EvidenceRef,
  FlutterFacts,
  IntentFilterRecord,
  MethodInspection,
  NativeFacts,
  PackageFacts,
  ProjectionFacts,
  ReaderDiagnostic,
  ReferenceTrace,
  ResourceFacts,
  SignatureFacts,
} from "./types.js";
import type { ReaCallOutcome, ReaCatalog } from "../rea/client.js";

export interface ParsedEvidence {
  readonly evidence: Record<string, unknown>;
  readonly normalized: Record<string, unknown> | null;
  readonly evidenceId: string;
  readonly retainedEvidenceId: string | null;
  readonly targetSha256: string | null;
  readonly limitations: readonly string[];
  readonly locations: readonly Record<string, unknown>[];
  readonly providerId: string | null;
  readonly operation: string | null;
  readonly confidence: string | null;
  readonly authority: string | null;
  readonly summary: Record<string, unknown> | null;
}

export function parseEvidence(outcome: ReaCallOutcome): ParsedEvidence {
  const evidence = outcome.evidence;
  if (evidence === null) {
    throw new ReaderError(
      "REA_TOOL_SCHEMA_CHANGED",
      `REA tool ${outcome.tool} returned no structured Evidence object.`,
      {
        details: { tool: outcome.tool, text: outcome.text.slice(0, 500) },
        remediation:
          "Use a REA MCP release that returns structured Evidence, or update the compatibility layer.",
      },
    );
  }
  const evidenceId = asString(evidence.evidence_id);
  if (evidenceId === null) {
    throw new ReaderError(
      "REA_TOOL_SCHEMA_CHANGED",
      `REA tool ${outcome.tool} returned Evidence without evidence_id.`,
      { details: { tool: outcome.tool } },
    );
  }
  const normalized = isRecord(evidence.normalized_result)
    ? evidence.normalized_result
    : null;
  const retained = normalized === null ? null : asString(normalized.parent_evidence_id);
  const subject = isRecord(evidence.subject) ? evidence.subject : null;
  const identity = subject !== null && isRecord(subject.identity) ? subject.identity : null;
  const provider = isRecord(evidence.provider) ? evidence.provider : null;
  const summary =
    normalized !== null && isRecord(normalized.summary) ? normalized.summary : null;
  return {
    evidence,
    normalized,
    evidenceId,
    retainedEvidenceId: retained ?? evidenceId,
    targetSha256: identity === null ? null : asString(identity.sha256),
    limitations: uniqueStrings(asArray(evidence.limitations).map((item) => asString(item))),
    locations: asArray(evidence.locations)
      .filter(isRecord)
      .slice(0, 20),
    providerId: provider === null ? null : asString(provider.id),
    operation: asString(evidence.operation),
    confidence: asString(evidence.confidence),
    authority: asString(evidence.authority),
    summary,
  };
}

export function evidenceRef(
  parsed: ParsedEvidence,
  catalog: ReaCatalog,
  tool: string,
): EvidenceRef {
  return {
    evidence_id: parsed.evidenceId,
    upstream_server: catalog.server.name,
    upstream_server_version: catalog.server.version,
    upstream_tool: tool,
    operation: parsed.operation,
    provider: parsed.providerId,
    provider_version:
      isRecord(parsed.evidence.provider) && asString(parsed.evidence.provider.version) !== null
        ? asString(parsed.evidence.provider.version)
        : null,
    subject_sha256: parsed.targetSha256,
    parent_evidence_id: parsed.retainedEvidenceId === parsed.evidenceId ? null : parsed.retainedEvidenceId,
    confidence: parsed.confidence,
    authority: parsed.authority,
    limitations: parsed.limitations,
    locations: parsed.locations,
    recorded_at: new Date().toISOString(),
  };
}

export function outcomeError(outcome: ReaCallOutcome, required: boolean): ReaderError {
  const error = outcome.error;
  const code = error?.code ?? "REA_ANALYSIS_FAILED";
  const message = error?.message ?? `REA tool ${outcome.tool} failed`;
  const remediation =
    error?.remediation === undefined
      ? undefined
      : typeof error.remediation === "string"
        ? error.remediation
        : isRecord(error.remediation) && typeof error.remediation.action === "string"
          ? error.remediation.action
          : JSON.stringify(error.remediation);
  const mapped =
    code === "capability_unavailable" || code === "unsupported_provider"
      ? "REA_PROVIDER_UNAVAILABLE"
      : code === "invalid_request" || code === "not_found"
        ? required
          ? "APK_INPUT_REJECTED"
          : "REA_ANALYSIS_FAILED"
        : required
          ? "REA_ANALYSIS_FAILED"
          : "REA_ANALYSIS_PARTIAL";
  return new ReaderError(mapped, message, {
    details: {
      tool: outcome.tool,
      upstream_code: code,
      upstream_category: error?.category ?? null,
      upstream_details: error?.details ?? null,
    },
    remediation: remediation ?? undefined,
    retryable: error?.retryable ?? false,
  });
}

const stripCapturedOutput = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(stripCapturedOutput);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([key]) => key !== "captured_output")
        .map(([key, item]) => [key, stripCapturedOutput(item)]),
    );
  }
  return value;
};

const boundedDiagnosticDetails = (
  details: Record<string, unknown>,
): Record<string, unknown> => {
  const raw = JSON.stringify(details);
  if (raw !== undefined && raw.length <= 8_000) return details;
  // Provider stderr/stdout can dwarf the actual reason; keep structured
  // diagnostics and drop captured output when details exceed the cap.
  const slim = stripCapturedOutput(details) as Record<string, unknown>;
  const trimmed = JSON.stringify(slim);
  if (trimmed !== undefined && trimmed.length <= 8_000) return slim;
  return {
    note: "Diagnostic details were bounded; captured provider output omitted.",
    preview: (trimmed ?? "").slice(0, 8_000),
  };
};

export function diagnosticFromError(
  error: ReaderError,
  tool: string | null,
): ReaderDiagnostic {
  return {
    code: error.code,
    message: error.message,
    tool,
    retryable: error.retryable,
    remediation: error.remediation?.action ?? null,
    ...(Object.keys(error.details).length > 0
      ? { details: boundedDiagnosticDetails(error.details) }
      : {}),
  };
}

export function packageFacts(parsed: ParsedEvidence): PackageFacts | null {
  const nr = parsed.normalized;
  if (nr === null) return null;
  const source = isRecord(nr.summary) ? nr.summary : nr;
  const packageName = asString(source.package_name);
  if (packageName === null && !("components" in source) && !("class_count" in source)) {
    return null;
  }
  const components = isRecord(source.components) ? source.components : null;
  const manifest = isRecord(source.manifest) ? source.manifest : null;
  const byKind = components !== null && isRecord(components.by_kind)
    ? Object.fromEntries(
        Object.entries(components.by_kind)
          .map(([key, value]) => [key, asNumber(value)] as const)
          .filter((entry): entry is readonly [string, number] => entry[1] !== null),
      )
    : null;
  return {
    package_name: packageName,
    version_name: asString(source.version_name),
    version_code: asString(source.version_code),
    min_sdk: asString(source.min_sdk),
    target_sdk: asString(source.target_sdk),
    permissions: uniqueStrings(asArray(source.permissions).map((item) => asString(item))),
    class_count: asNumber(source.class_count),
    resource_count: asNumber(source.resource_count),
    manifest_status: manifest === null ? null : asString(manifest.status),
    manifest_bytes:
      manifest === null
        ? null
        : asNumber(manifest.reported_total_bytes) ??
          asNumber(manifest.text_code_units) ??
          asNumber(manifest.code_units),
    manifest_text_available:
      manifest === null ? null : asBoolean(manifest.text_included),
    component_counts:
      byKind ??
      (components !== null && asNumber(components.matching_components) !== null
        ? { total: asNumber(components.matching_components) as number }
        : null),
    engine: isRecord(source.engine) ? source.engine : null,
    evidence_id: parsed.evidenceId,
    retained_evidence_id: parsed.retainedEvidenceId,
  };
}

function parseIntentFilters(raw: unknown): IntentFilterRecord[] {
  return asArray(raw)
    .filter(isRecord)
    .slice(0, 32)
    .map((filter) => ({
      actions: uniqueStrings(asArray(filter.actions).map((item) => asString(item))),
      categories: uniqueStrings(asArray(filter.categories).map((item) => asString(item))),
      data: asArray(filter.data)
        .filter(isRecord)
        .slice(0, 64)
        .map((data) => ({
          scheme: asString(data.scheme),
          host: asString(data.host),
          port: asString(data.port),
          path: asString(data.path),
          path_prefix: asString(data.path_prefix),
          path_pattern: asString(data.path_pattern),
          mime_type: asString(data.mime_type),
        })),
      coverage: asString(filter.coverage),
    }));
}

export function componentRecord(raw: unknown, evidenceId: string): ComponentRecord | null {
  if (!isRecord(raw)) return null;
  const name = asString(raw.name) ?? asString(raw.declared_name);
  if (name === null) return null;
  const authoritiesRaw = raw.authorities;
  const authorities = Array.isArray(authoritiesRaw)
    ? uniqueStrings(authoritiesRaw.map((item) => asString(item)))
    : typeof authoritiesRaw === "string"
      ? [authoritiesRaw]
      : null;
  return {
    kind: asString(raw.kind) ?? "unknown",
    name,
    declared_name: asString(raw.declared_name),
    exported: asBoolean(raw.exported),
    exported_default: asBoolean(raw.exported_default),
    permission: asString(raw.permission),
    permission_source: asString(raw.permission_source),
    intent_filter_count: asNumber(raw.intent_filter_count),
    actions: uniqueStrings(asArray(raw.actions).map((item) => asString(item))),
    categories: uniqueStrings(asArray(raw.categories).map((item) => asString(item))),
    authorities,
    target_activity: asString(raw.target_activity),
    enabled: asBoolean(raw.enabled),
    process: asString(raw.process),
    intent_filters: parseIntentFilters(raw.intent_filters),
    location: isRecord(raw.location) ? raw.location : null,
    declaration_coverage: asString(raw.declaration_coverage),
    source_index: asNumber(raw.source_index),
    evidence_id: evidenceId,
  };
}

export function componentsFromEvidence(parsed: ParsedEvidence): {
  components: ComponentRecord[];
  status: "complete" | "partial" | "unknown";
  total: number | null;
  note: string;
} {
  const nr = parsed.normalized;
  if (nr === null) {
    return { components: [], status: "unknown", total: null, note: "No normalized view." };
  }
  const items = Array.isArray(nr.items)
    ? nr.items
    : isRecord(nr.components) && Array.isArray(nr.components.items)
      ? nr.components.items
      : [];
  const coverage = isRecord(nr.coverage) ? nr.coverage : null;
  const sourceStatus = asString(nr.source_status);
  const status =
    sourceStatus === "complete" || sourceStatus === "partial"
      ? sourceStatus
      : asString(coverage?.status) === "complete-within-view"
        ? "complete"
        : "partial";
  const total = asNumber(coverage?.total) ?? asNumber(nr.source_components);
  return {
    components: items
      .map((item) => componentRecord(item, parsed.evidenceId))
      .filter((item): item is ComponentRecord => item !== null),
    status: status === "complete" ? "complete" : "partial",
    total,
    note:
      items.length === 0
        ? "The upstream view returned no component rows. This is not proof that the APK declares no components."
        : `Read ${items.length} declared component row(s)${total === null ? "" : ` of ${total}`} from the retained manifest projection.`,
  };
}

export interface ClassSearchFacts {
  readonly query: string;
  readonly matches: readonly string[];
  readonly total_classes: number | null;
  readonly next_offset: number | null;
  readonly duplicate_names: readonly string[];
  readonly coverage: string | null;
}

export function classSearchFacts(parsed: ParsedEvidence): ClassSearchFacts | null {
  const nr = parsed.normalized;
  if (nr === null) return null;
  const summary = isRecord(nr.summary) ? nr.summary : nr;
  const matches = uniqueStrings(
    asArray(summary.matches ?? nr.matches ?? nr.items).map((item) => asString(item)),
  );
  if (matches.length === 0 && !("total_classes" in summary) && !("total_classes" in nr)) {
    return null;
  }
  return {
    query: asString(summary.query) ?? asString(nr.query) ?? "",
    matches,
    total_classes: asNumber(summary.total_classes) ?? asNumber(nr.total_classes),
    next_offset: asNumber(summary.next_offset) ?? asNumber(nr.next_offset),
    duplicate_names: uniqueStrings(
      asArray(summary.duplicate_names ?? nr.duplicate_names).map((item) => asString(item)),
    ),
    coverage: asString(summary.coverage) ?? asString(nr.coverage),
  };
}

const viewFacetOf = (nr: Record<string, unknown>): string | null => {
  const direct = asString(nr.facet);
  if (direct !== null) return direct;
  return isRecord(nr.view) ? asString(nr.view.facet) : null;
};

export function classInspection(
  parsed: ParsedEvidence,
  expectedClassName: string | null = null,
): ClassInspection | null {
  const nr = parsed.normalized;
  if (nr === null) return null;
  const summary = isRecord(nr.summary) ? nr.summary : nr;
  const className =
    asString(summary.class_name) ?? asString(nr.class_name) ?? expectedClassName;
  if (className === null) return null;
  const facet = viewFacetOf(nr);
  const overloaded =
    isRecord(summary.overloaded_methods) && Array.isArray(summary.overloaded_methods.items)
      ? summary.overloaded_methods.items
      : [];
  const summaryMethods = Array.isArray(summary.methods)
    ? summary.methods
    : overloaded;
  const methods =
    asArray(nr.methods).length > 0
      ? asArray(nr.methods)
      : facet === "methods" && Array.isArray(nr.items)
        ? asArray(nr.items)
        : summaryMethods;
  const fields =
    Array.isArray(nr.fields) && nr.fields.length > 0
      ? nr.fields
      : facet === "fields" && Array.isArray(nr.items)
        ? nr.items
        : Array.isArray(summary.fields)
          ? summary.fields
          : [];
  const inner = Array.isArray(nr.inner_classes)
    ? nr.inner_classes
    : Array.isArray(summary.inner_classes)
      ? summary.inner_classes
      : [];
  const counts = isRecord(summary.counts) ? summary.counts : null;
  return {
    class_name: className,
    methods: methods
      .filter(isRecord)
      .slice(0, 500)
      .map((method) => ({
        name: asString(method.name) ?? "?",
        reported_signature: asString(method.reported_signature) ?? "",
        overload_index: asNumber(method.overload_index),
        is_constructor: asBoolean(method.is_constructor) ?? false,
        dex_descriptor: asString(method.dex_descriptor),
      })),
    fields: fields
      .filter(isRecord)
      .slice(0, 500)
      .map((field) => ({
        name: asString(field.name) ?? "?",
        type: asString(field.reported_type) ?? "",
        static_value:
          isRecord(field.dex_static_value)
            ? JSON.stringify(field.dex_static_value).slice(0, 500)
            : asString(field.dex_static_value),
      })),
    inner_classes: uniqueStrings(inner.map((item) => asString(item))),
    method_count: counts === null ? asNumber(nr.method_count) : asNumber(counts.methods),
    evidence_id: parsed.evidenceId,
    retained_evidence_id: parsed.retainedEvidenceId === parsed.evidenceId ? null : parsed.retainedEvidenceId,
    limitations: parsed.limitations,
  };
}

export function methodInspection(parsed: ParsedEvidence): MethodInspection | null {
  const nr = parsed.normalized;
  if (nr === null) return null;
  const summary = isRecord(nr.summary) ? nr.summary : nr;
  const className = asString(summary.class_name) ?? asString(nr.class_name);
  const method = isRecord(summary.method) ? summary.method : isRecord(nr.method) ? nr.method : null;
  const methodName = method === null ? asString(nr.method_name) : asString(method.name);
  if (className === null || methodName === null) return null;
  const source = isRecord(summary.source) ? summary.source : isRecord(nr.source) ? nr.source : null;
  const sourceText = source === null ? "" : asString(source.text) ?? "";
  return {
    class_name: className,
    method_name: methodName,
    overload_index: method === null ? asNumber(nr.overload_index) : asNumber(method.overload_index),
    reported_signature:
      method === null ? asString(nr.reported_signature) : asString(method.reported_signature),
    representation: asString(summary.representation) ?? asString(nr.representation),
    body_status: asString(summary.body_status) ?? asString(nr.body_status),
    source_excerpt: sourceText.slice(0, 6_000),
    evidence_id: parsed.evidenceId,
    retained_evidence_id: parsed.retainedEvidenceId === parsed.evidenceId ? null : parsed.retainedEvidenceId,
    limitations: parsed.limitations,
  };
}

export function referenceTrace(
  parsed: ParsedEvidence,
  expectedClassName: string | null = null,
  expectedMethodName: string | null = null,
): ReferenceTrace | null {
  const nr = parsed.normalized;
  if (nr === null) return null;
  const summary = isRecord(nr.summary) ? nr.summary : nr;
  const target = isRecord(nr.target) ? nr.target : null;
  const className =
    asString(summary.class_name) ??
    asString(nr.class_name) ??
    (target === null ? null : asString(target.class_name)) ??
    expectedClassName;
  if (className === null) return null;
  const references = Array.isArray(nr.references)
    ? nr.references
    : Array.isArray(nr.items)
      ? nr.items
      : [];
  return {
    class_name: className,
    method_name:
      asString(summary.method_name) ??
      asString(nr.method_name) ??
      (target === null ? null : asString(target.method_name)) ??
      expectedMethodName,
    overload_index:
      asNumber(summary.overload_index) ??
      asNumber(nr.overload_index) ??
      (target === null ? null : asNumber(target.overload_index)),
    total:
      asNumber(summary.total) ??
      asNumber(nr.total) ??
      (target === null ? null : asNumber(target.total)) ??
      references.length,
    references: references
      .filter(isRecord)
      .slice(0, 200)
      .map((reference) => ({
        name: asString(reference.name) ?? asString(reference.reported_full_name) ?? "?",
        containing_class: (() => {
          const containing = asString(reference.containing_class)?.trim() ?? "";
          return containing.length === 0 ? "?" : containing;
        })(),
        reported_full_name: asString(reference.reported_full_name) ?? "?",
        kind: asString(reference.kind) ?? "unknown",
        source_selector: isRecord(reference.source_selector)
          ? reference.source_selector
          : null,
      })),
    evidence_id: parsed.evidenceId,
    retained_evidence_id: parsed.retainedEvidenceId === parsed.evidenceId ? null : parsed.retainedEvidenceId,
    limitations: parsed.limitations,
  };
}

export function signatureFacts(parsed: ParsedEvidence): SignatureFacts | null {
  const nr = parsed.normalized;
  if (nr === null) return null;
  const summary = isRecord(nr.summary) ? nr.summary : nr;
  if (!("schemes" in summary) && !("signers" in summary)) return null;
  const signers = asArray(summary.signers).filter(isRecord);
  return {
    schemes: isRecord(summary.schemes) ? summary.schemes : {},
    signer_count: signers.length,
    signer_certificate_sha256: uniqueStrings(
      signers.map((signer) => asString(signer.certificate_sha256)),
    ),
    verified: false,
    evidence_id: parsed.evidenceId,
    limitations: parsed.limitations,
  };
}

export function resourceFacts(parsed: ParsedEvidence): ResourceFacts | null {
  const nr = parsed.normalized;
  if (nr === null) return null;
  const summary = isRecord(nr.summary) ? nr.summary : nr;
  if (!("string_tables" in summary) && !("decoded_file_count" in summary) && !("items" in nr)) {
    return null;
  }
  const tables = asArray(summary.string_tables).filter(isRecord);
  const sampleCandidates: Record<string, unknown>[] = [
    ...asArray(nr.items).filter(isRecord),
    ...asArray(summary.strings).filter(isRecord),
    ...(isRecord(summary.primary_strings)
      ? asArray(summary.primary_strings.items).filter(isRecord)
      : []),
    ...tables.flatMap((table) => asArray(table.items).filter(isRecord)),
  ];
  const items = sampleCandidates.filter(
    (item) => asString(item.name) !== null || asString(item.value) !== null,
  );
  const locales = uniqueStrings(asArray(summary.locales).map((item) => asString(item)));
  const stringCount = tables.reduce(
    (sum, table) => sum + (asNumber(table.total_count) ?? 0),
    0,
  );
  return {
    status: asString(summary.coverage) ?? asString(nr.decode_coverage) ?? "unknown",
    string_count: tables.length > 0 ? stringCount : null,
    table_count: tables.length > 0 ? tables.length : null,
    locales,
    sample_strings: items.slice(0, 50).map((item) => ({
      name: asString(item.name),
      value: asString(item.value),
      locale: asString(item.locale),
    })),
    evidence_id: parsed.evidenceId,
    limitations: parsed.limitations,
  };
}

export function nativeFacts(parsed: ParsedEvidence): NativeFacts | null {
  const nr = parsed.normalized;
  if (nr === null) return null;
  const summary = isRecord(nr.summary) ? nr.summary : nr;
  const counts = isRecord(summary.counts) ? summary.counts : isRecord(nr.counts) ? nr.counts : null;
  if (counts === null && !("library_inventory" in summary) && !("native_inventory" in summary)) {
    return null;
  }
  const libraries = asArray(summary.libraries).filter(isRecord);
  const libraryNames = uniqueStrings(
    libraries.flatMap((library) => [asString(library.name), asString(library.path)]),
  );
  return {
    declarations: counts === null ? null : asNumber(counts.declarations),
    libraries: counts === null ? null : asNumber(counts.libraries),
    candidates: counts === null ? null : asNumber(counts.candidates),
    bindings: counts === null ? null : asNumber(counts.bindings),
    library_names: libraryNames,
    native_libraries_from_inventory: [],
    dex_entries: [],
    runtime_families: [],
    evidence_ids: [parsed.evidenceId],
    limitations: parsed.limitations,
  };
}

export function flutterFacts(parsed: ParsedEvidence): FlutterFacts | null {
  const nr = parsed.normalized;
  if (nr === null) return null;
  if (!("flutter_detected" in nr)) return null;
  return {
    detected: nr.flutter_detected === true,
    abis: uniqueStrings(asArray(nr.abis).map((item) => asString(item))),
    coverage: asString(nr.coverage),
    evidence_id: parsed.evidenceId,
  };
}

export interface AndroidGraphProjection extends ProjectionFacts {}

export function androidGraphProjection(parsed: ParsedEvidence): ProjectionFacts | null {
  const nr = parsed.normalized;
  if (nr === null || !("components" in nr) || asString(nr.root_format) !== "apk") return null;
  const components = isRecord(nr.components) ? nr.components : {};
  const names = (key: string): string[] =>
    uniqueStrings(
      asArray(components[key])
        .filter(isRecord)
        .map((item) => asString(item.path) ?? asString(item.name)),
    );
  return {
    nativeLibraries: names("native_libraries"),
    dexEntries: names("dex"),
    runtimeFamilies: uniqueStrings(asArray(nr.runtime_families).map((item) => asString(item))),
    signingEntries: names("signing"),
    resourceEntries: names("resources"),
    bridgeCandidates:
      isRecord(nr.bridge_candidate_coverage)
        ? asNumber(nr.bridge_candidate_coverage.total_candidates)
        : null,
    evidenceId: parsed.evidenceId,
  };
}

export function sourceSnippetHasUrl(source: string): string[] {
  return uniqueStrings(
    [...source.matchAll(/https?:\/\/[^\s"'<>)\\]+/gu)].map((match) =>
      (match[0] ?? "").replace(/[.,;:]+$/u, "").slice(0, 500),
    ),
  ).slice(0, 10);
}
