import { z } from "zod";
import { ReaderError } from "../errors.js";
import { analyzeInput, capabilitiesInput, classesInput, componentsInput, evidenceInput, featureInput, featuresInput, findingsInput, graphInput, inspectClassInput, inspectMethodInput, listAnalysesInput, reportInput, searchInput, summaryInput, traceReferencesInput, traceWorkflowInput, } from "./schemas.js";
const toJsonSchema = (schema) => {
    const generated = z.toJSONSchema(schema, {
        target: "draft-7",
        io: "input",
    });
    delete generated.$schema;
    if (generated.type !== "object") {
        throw new Error("Reader tool input schemas must be JSON objects.");
    }
    return generated;
};
const validate = (schema, args) => {
    const parsed = schema.safeParse(args ?? {});
    if (!parsed.success) {
        throw new ReaderError("INVALID_INPUT", "Reader tool arguments did not match the advertised schema.", {
            details: {
                issues: parsed.error.issues.slice(0, 20).map((issue) => ({
                    path: issue.path.join("."),
                    code: issue.code,
                    message: issue.message,
                })),
            },
            remediation: "Call tools/list and supply arguments that match this tool's inputSchema.",
        });
    }
    return parsed.data;
};
const annotations = (options) => ({
    readOnlyHint: options.readOnly,
    destructiveHint: options.destructive ?? false,
    idempotentHint: options.idempotent,
    openWorldHint: false,
});
export function readerToolDefinitions(service) {
    return [
        {
            name: "reaforge_capabilities",
            title: "REAforge Capabilities",
            description: "Connect to the configured REA MCP server, report its identity and full tool count, verify the required Android tool contracts, and report provider readiness (JADX, Apktool, Flutter, signature, JNI). This tool does not open or analyze an APK. Static-only reader: device/runtime tools are never invoked automatically.",
            inputSchema: toJsonSchema(capabilitiesInput),
            annotations: annotations({ readOnly: true, idempotent: true }),
            handler: async (_args, context) => {
                validate(capabilitiesInput, _args);
                return service.capabilities({
                    signal: context.signal,
                    onProgress: context.onProgress,
                });
            },
        },
        {
            name: "reaforge_list_analyses",
            title: "List REAforge Analyses",
            description: "List persisted REAforge analyses in the configured state directory, newest first. Returns compact summaries only; use reaforge_summary for one analysis.",
            inputSchema: toJsonSchema(listAnalysesInput),
            annotations: annotations({ readOnly: true, idempotent: true }),
            handler: async (args) => {
                const input = validate(listAnalysesInput, args);
                return service.listAnalyses({ limit: input.limit ?? 50 });
            },
        },
        {
            name: "reaforge_analyze",
            title: "Analyze an APK (static only)",
            description: "Admit a caller-selected APK, verify ZIP structure and SHA-256, then run a bounded static analysis through REA: package/manifest facts, paged components, signing-block structure, artifact inventory, application graph, Flutter indicators, optional resources/JNI, and an optional feature-question investigation. Every upstream Evidence ID, subject digest, limitation and coverage boundary is preserved. The APK is never executed and no device is contacted. Long-running; supports MCP progress and cancellation. Returns a summary and analysis_id for paging.",
            inputSchema: toJsonSchema(analyzeInput),
            annotations: annotations({ readOnly: false, idempotent: false }),
            handler: async (args, context) => {
                const input = validate(analyzeInput, args);
                return service.analyze({
                    path: input.path,
                    profile: input.profile ?? "quick",
                    ...(input.question === undefined ? {} : { question: input.question }),
                    ...(input.include_resources === undefined
                        ? {}
                        : { include_resources: input.include_resources }),
                    ...(input.include_signature === undefined
                        ? {}
                        : { include_signature: input.include_signature }),
                    ...(input.include_native === undefined
                        ? {}
                        : { include_native: input.include_native }),
                    ...(input.include_flutter === undefined
                        ? {}
                        : { include_flutter: input.include_flutter }),
                    ...(input.include_graph === undefined
                        ? {}
                        : { include_graph: input.include_graph }),
                    ...(input.max_components === undefined
                        ? {}
                        : { max_components: input.max_components }),
                    ...(input.max_inspected_classes === undefined
                        ? {}
                        : { max_inspected_classes: input.max_inspected_classes }),
                    ...(input.max_inspected_methods === undefined
                        ? {}
                        : { max_inspected_methods: input.max_inspected_methods }),
                }, { signal: context.signal, onProgress: context.onProgress });
            },
        },
        {
            name: "reaforge_summary",
            title: "APK Analysis Summary",
            description: "Return a compact, summary-first view of one persisted analysis: target digest, REA identity, package facts, coverage states, counts, top findings, unknowns, limits and next investigations. Use this before paging detailed tools.",
            inputSchema: toJsonSchema(summaryInput),
            annotations: annotations({ readOnly: true, idempotent: true }),
            handler: async (args) => {
                const input = validate(summaryInput, args);
                return service.summary(input.analysis_id);
            },
        },
        {
            name: "reaforge_components",
            title: "Page APK Components",
            description: "Page projected manifest component declarations with kind, exported/exported-default, permission, authorities, actions and intent-filter data. Supports case-insensitive name/authority search and filters. Coverage and page totals are explicit; an omitted component is not proof of absence.",
            inputSchema: toJsonSchema(componentsInput),
            annotations: annotations({ readOnly: true, idempotent: true }),
            handler: async (args) => {
                const input = validate(componentsInput, args);
                return service.components(input.analysis_id, {
                    offset: input.offset ?? 0,
                    limit: input.limit ?? 25,
                    ...(input.search === undefined ? {} : { search: input.search }),
                    ...(input.kind === undefined ? {} : { kind: input.kind }),
                    ...(input.exported === undefined ? {} : { exported: input.exported }),
                    ...(input.missing_permission === undefined
                        ? {}
                        : { missing_permission: input.missing_permission }),
                });
            },
        },
        {
            name: "reaforge_findings",
            title: "APK Findings and Observations",
            description: "Page findings labelled as fact, derivation, hypothesis or unknown, with confidence, review priority, Evidence IDs and limitations. Includes observations, unknowns and next investigations. Findings are review aids, not vulnerability or malware verdicts.",
            inputSchema: toJsonSchema(findingsInput),
            annotations: annotations({ readOnly: true, idempotent: true }),
            handler: async (args) => {
                const input = validate(findingsInput, args);
                return service.findings(input.analysis_id, {
                    offset: input.offset ?? 0,
                    limit: input.limit ?? 10,
                    ...(input.category === undefined ? {} : { category: input.category }),
                    ...(input.priority === undefined ? {} : { priority: input.priority }),
                    ...(input.kind === undefined ? {} : { kind: input.kind }),
                    ...(input.include_observations === undefined
                        ? {}
                        : { include_observations: input.include_observations }),
                });
            },
        },
        {
            name: "reaforge_features",
            title: "APK Feature Investigations",
            description: "Page static feature investigations recorded for an analysis. Each feature contains its query terms, candidate classes with scores and matched terms, inspected method Evidence, status supported/weak/unknown, limitations and next investigations. Supported means candidate code exists, never that the feature runs.",
            inputSchema: toJsonSchema(featuresInput),
            annotations: annotations({ readOnly: true, idempotent: true }),
            handler: async (args) => {
                const input = validate(featuresInput, args);
                return service.features(input.analysis_id, {
                    offset: input.offset ?? 0,
                    limit: input.limit ?? 10,
                    ...(input.status === undefined ? {} : { status: input.status }),
                });
            },
        },
        {
            name: "reaforge_evidence",
            title: "APK Evidence Index",
            description: "Page stored Evidence references with upstream Evidence IDs, producing tool, provider/version, subject SHA-256, parent Evidence ID, authority, confidence, locations and limitations. Also reports integrity: referenced IDs that do not resolve in the stored index. Raw upstream payloads remain in the REA session; this reader stores bounded references, not unbounded raw bodies.",
            inputSchema: toJsonSchema(evidenceInput),
            annotations: annotations({ readOnly: true, idempotent: true }),
            handler: async (args) => {
                const input = validate(evidenceInput, args);
                return service.evidence(input.analysis_id, {
                    offset: input.offset ?? 0,
                    limit: input.limit ?? 10,
                    ...(input.tool === undefined ? {} : { tool: input.tool }),
                    ...(input.evidence_id === undefined ? {} : { evidence_id: input.evidence_id }),
                });
            },
        },
        {
            name: "reaforge_graph",
            title: "Page Static Provenance Graph",
            description: "Page the reader's provenance-aware static graph: app, components, permissions, intent actions, classes, methods, native libraries, DEX entries, signers, feature nodes and URL string-literal endpoints. Every edge carries status, confidence, Evidence IDs and limitations. Runtime calls, reflection and dynamic dispatch are not inferred.",
            inputSchema: toJsonSchema(graphInput),
            annotations: annotations({ readOnly: true, idempotent: true }),
            handler: async (args) => {
                const input = validate(graphInput, args);
                return service.graph(input.analysis_id, {
                    offset: input.offset ?? 0,
                    limit: input.limit ?? 25,
                    edge_offset: input.edge_offset ?? 0,
                    edge_limit: input.edge_limit ?? 50,
                    ...(input.node_type === undefined ? {} : { node_type: input.node_type }),
                    ...(input.edge_kind === undefined ? {} : { edge_kind: input.edge_kind }),
                    ...(input.node_id === undefined ? {} : { node_id: input.node_id }),
                });
            },
        },
        {
            name: "reaforge_classes",
            title: "List Inspected Classes",
            description: "List only the classes, methods and reference traces explicitly inspected for this analysis, with their Evidence IDs. Absence from this list is not absence from the APK. Use reaforge_search to discover uninspected class names.",
            inputSchema: toJsonSchema(classesInput),
            annotations: annotations({ readOnly: true, idempotent: true }),
            handler: async (args) => {
                const input = validate(classesInput, args);
                return service.classes(input.analysis_id, {
                    offset: input.offset ?? 0,
                    limit: input.limit ?? 25,
                    ...(input.search === undefined ? {} : { search: input.search }),
                });
            },
        },
        {
            name: "reaforge_inspect_class",
            title: "Inspect an Android Class",
            description: "Inspect one exact class through REA and persist the class inventory plus bounded method pages (and optionally fields/static values) into the analysis. Returns Evidence IDs, overload indices for disambiguation and explicit bounded-page limitations. Static only.",
            inputSchema: toJsonSchema(inspectClassInput),
            annotations: annotations({ readOnly: false, idempotent: false }),
            handler: async (args, context) => {
                const input = validate(inspectClassInput, args);
                return service.inspectClass(input.analysis_id, input.class_name, {
                    signal: context.signal,
                    method_limit: input.method_limit ?? 200,
                    include_fields: input.include_fields ?? false,
                });
            },
        },
        {
            name: "reaforge_inspect_method",
            title: "Inspect an Android Method",
            description: "Decompile one method overload through REA and persist the bounded source excerpt with its Evidence ID. Use reaforge_inspect_class first to select an overload index. Static only; decompiled source does not establish runtime execution.",
            inputSchema: toJsonSchema(inspectMethodInput),
            annotations: annotations({ readOnly: false, idempotent: false }),
            handler: async (args, context) => {
                const input = validate(inspectMethodInput, args);
                return service.inspectMethod(input.analysis_id, input.class_name, input.method_name, {
                    signal: context.signal,
                    ...(input.overload_index === undefined
                        ? {}
                        : { overload_index: input.overload_index }),
                });
            },
        },
        {
            name: "reaforge_trace_references",
            title: "Trace Static Android References",
            description: "Trace incoming static using nodes to a class or selected method overload through REA, page reference rows from retained Evidence, and persist the trace. Reports totals, coverage limits and Evidence. Reflection, JNI, service locators and runtime dispatch are explicitly not inferred.",
            inputSchema: toJsonSchema(traceReferencesInput),
            annotations: annotations({ readOnly: false, idempotent: false }),
            handler: async (args, context) => {
                const input = validate(traceReferencesInput, args);
                return service.traceReferences(input.analysis_id, input.class_name, {
                    signal: context.signal,
                    ...(input.method_name === undefined ? {} : { method_name: input.method_name }),
                    ...(input.overload_index === undefined
                        ? {}
                        : { overload_index: input.overload_index }),
                    ...(input.reference_limit === undefined
                        ? {}
                        : { reference_limit: input.reference_limit }),
                });
            },
        },
        {
            name: "reaforge_trace_workflow",
            title: "Trace a Bounded Static Workflow",
            description: "Build a bounded reverse static reference chain from a target class/method toward callers using REA traces. Depth and node budgets are explicit; every truncation is reported. This is not a runtime call trace and does not establish execution order.",
            inputSchema: toJsonSchema(traceWorkflowInput),
            annotations: annotations({ readOnly: false, idempotent: false }),
            handler: async (args, context) => {
                const input = validate(traceWorkflowInput, args);
                return service.traceWorkflow(input.analysis_id, input.target_class, {
                    signal: context.signal,
                    ...(input.target_method === undefined ? {} : { target_method: input.target_method }),
                    ...(input.overload_index === undefined
                        ? {}
                        : { overload_index: input.overload_index }),
                    ...(input.max_depth === undefined ? {} : { max_depth: input.max_depth }),
                    ...(input.max_nodes === undefined ? {} : { max_nodes: input.max_nodes }),
                });
            },
        },
        {
            name: "reaforge_investigate_feature",
            title: "Investigate a Feature Question",
            description: "Run an additional static feature investigation against an existing analysis: search class names, inspect a bounded set of candidate classes/methods, optionally trace the top method, and persist the feature. Returns candidates, matched terms, Evidence IDs and explicit heuristic limitations.",
            inputSchema: toJsonSchema(featureInput),
            annotations: annotations({ readOnly: false, idempotent: false }),
            handler: async (args, context) => {
                const input = validate(featureInput, args);
                return service.investigateFeature(input.analysis_id, input.question, {
                    signal: context.signal,
                    ...(input.max_inspected_classes === undefined
                        ? {}
                        : { max_inspected_classes: input.max_inspected_classes }),
                    ...(input.max_inspected_methods === undefined
                        ? {}
                        : { max_inspected_methods: input.max_inspected_methods }),
                });
            },
        },
        {
            name: "reaforge_search",
            title: "Search Android Class Names",
            description: "Search top-level class names in the analyzed APK through REA with a case-sensitive substring, page the matches, and preserve the search Evidence ID in the analysis. This is name discovery, not feature confirmation.",
            inputSchema: toJsonSchema(searchInput),
            annotations: annotations({ readOnly: false, idempotent: false }),
            handler: async (args, context) => {
                const input = validate(searchInput, args);
                return service.search(input.analysis_id, input.query, {
                    signal: context.signal,
                    offset: input.offset ?? 0,
                    limit: input.limit ?? 25,
                });
            },
        },
        {
            name: "reaforge_report",
            title: "Export APK Understanding Dossier",
            description: "Build the summary-first APK understanding dossier overview. format=summary returns the overview inline. format=json and format=markdown persist a mode-0600 report under REAFORGE_REPORTS_DIR and return its path, byte size and SHA-256 plus the overview; with write=false, Markdown is returned inline within the configured output budget and JSON reports content metadata instead of an oversized inline payload. The full report preserves every Evidence ID, target digest, coverage state, limitation, unknown and the static-only disclaimer.",
            inputSchema: toJsonSchema(reportInput),
            annotations: annotations({ readOnly: false, idempotent: true }),
            handler: async (args) => {
                const input = validate(reportInput, args);
                return service.report(input.analysis_id, input.format ?? "summary", {
                    write: input.write ?? true,
                });
            },
        },
    ];
}
//# sourceMappingURL=reader.js.map