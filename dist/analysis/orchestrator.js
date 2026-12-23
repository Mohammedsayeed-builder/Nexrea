import { config } from "../config.js";
import { ReaderError, errorMessage, isReaderError } from "../errors.js";
import { assertCompatible, buildCompatibilityReport, inspectCapabilities, } from "../rea/capabilities.js";
import { ReaMcpClient, TESTED_REA_VERSION, } from "../rea/client.js";
import { sha256Text, stableId } from "../util/hash.js";
import { asArray, asNumber, asString, isRecord, pageOf, uniqueStrings, } from "../util/text.js";
import { AnalysisDraft } from "./draft.js";
import { extractSearchTerms, scoreClass, scoreMethod } from "./features.js";
import { buildFindings } from "./findings.js";
import { buildGraph } from "./graph.js";
import { androidGraphProjection, classInspection, classSearchFacts, componentsFromEvidence, diagnosticFromError, flutterFacts, methodInspection, nativeFacts, outcomeError, packageFacts, parseEvidence, referenceTrace, resourceFacts, signatureFacts, } from "./ingest.js";
import { AnalysisStore } from "./store.js";
import { validateApkPath } from "./validate.js";
import { buildDossier, buildDossierOverview, renderMarkdown } from "./dossier.js";
import { writeReportFile } from "./report.js";
import { READER_NAME, READER_VERSION } from "../version.js";
export { READER_NAME, READER_VERSION };
const clamp = (value, fallback, min, max) => {
    if (value === undefined || !Number.isFinite(value))
        return fallback;
    return Math.max(min, Math.min(max, Math.trunc(value)));
};
const priorityRank = {
    high: 0,
    medium: 1,
    low: 2,
};
const COMPONENT_FIELDS = [
    "kind",
    "declared_name",
    "name",
    "exported",
    "exported_default",
    "permission",
    "permission_source",
    "intent_filter_count",
    "actions",
    "categories",
    "authorities",
    "target_activity",
    "declaration_coverage",
    "declaration_index",
    "location",
    "enabled",
    "process",
    "intent_filters",
];
const REFERENCE_FIELDS = [
    "kind",
    "name",
    "reported_full_name",
    "containing_class",
    "top_class",
    "source_line",
    "dex_offset",
    "source_selector",
    "direct_invokes_exhaustive",
    "direct_invokes",
];
const PLAN = [
    ["validate", "Admit the APK, verify ZIP structure and compute SHA-256"],
    ["connect", "Connect to REA and verify required Android tool contracts"],
    ["package", "Inspect package, SDKs, permissions and manifest projection"],
    ["components", "Page component declarations from retained manifest Evidence"],
    ["signature", "Inspect static APK signing-block structure"],
    ["inventory", "Inventory APK container entries"],
    ["graph", "Project REA's Android application graph"],
    ["flutter", "Identify Flutter build indicators"],
    ["resources", "Decode resource tables and localized strings"],
    ["native", "Inspect JNI declarations and native-library bindings"],
    ["features", "Investigate the caller's feature question statically"],
    ["finalize", "Assemble findings, provenance graph and dossier"],
];
const isFatal = (error, signal) => {
    if (signal?.aborted === true)
        return true;
    return isReaderError(error) && error.code === "APK_INPUT_REJECTED";
};
const evidenceIds = (...groups) => uniqueStrings(groups.flat());
const sortFindings = (findings) => [...findings].sort((left, right) => priorityRank[left.review_priority] - priorityRank[right.review_priority] ||
    left.title.localeCompare(right.title));
const recordSummary = (record) => {
    const exported = record.components.filter((component) => component.exported === true ||
        (component.exported === null && component.exported_default === true)).length;
    return {
        analysis_id: record.analysis_id,
        status: record.status,
        profile: record.profile,
        question: record.question,
        created_at: record.created_at,
        updated_at: record.updated_at,
        target: {
            filename: record.apk.filename,
            path: record.apk.resolved_path,
            bytes: record.apk.bytes,
            sha256: record.apk.sha256,
            upstream_sha256: record.upstream_target_sha256,
            digest_matches: record.target_digest_matches,
        },
        rea: record.rea,
        package: record.package === null
            ? null
            : {
                package_name: record.package.package_name,
                version_name: record.package.version_name,
                version_code: record.package.version_code,
                min_sdk: record.package.min_sdk,
                target_sdk: record.package.target_sdk,
                class_count: record.package.class_count,
                resource_count: record.package.resource_count,
                permission_count: record.package.permissions.length,
            },
        counts: {
            components: record.components.length,
            exported_components: exported,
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
            signature: record.signature === null ? "not-inspected" : "inspected-structure-only",
            resources: record.resources === null ? "not-decoded" : record.resources.status,
            native: record.native === null ? "not-inspected" : "inspected-structure-only",
            flutter: record.flutter === null ? "not-inspected" : record.flutter.detected ? "detected" : "not-detected",
            projection: record.projection === null ? "not-projected" : "projected",
            graph_truncated: {
                nodes: record.graph.truncated_nodes,
                edges: record.graph.truncated_edges,
            },
        },
        top_findings: sortFindings(record.findings)
            .slice(0, 10)
            .map((finding) => ({
            finding_id: finding.finding_id,
            title: finding.title,
            category: finding.category,
            kind: finding.kind,
            confidence: finding.confidence,
            review_priority: finding.review_priority,
            evidence_refs: finding.evidence_refs.slice(0, 8),
        })),
        unknowns: record.unknowns.slice(0, 10),
        limitations: record.limitations.slice(0, 10),
        next_investigations: record.next_investigations.slice(0, 10),
        evidence_truncated: record.evidence_truncated,
        static_only: true,
        authorization_acknowledged: true,
        report_schema_version: record.report_schema_version,
    };
};
const integrityOf = (record) => {
    const known = new Set(record.evidence.map((item) => item.evidence_id));
    const referenced = new Set();
    const consider = (ids) => {
        for (const id of ids)
            if (id.startsWith("ev_"))
                referenced.add(id);
    };
    for (const finding of record.findings)
        consider(finding.evidence_refs);
    for (const observation of record.observations)
        consider(observation.evidence_refs);
    for (const feature of record.features)
        consider(feature.evidence_refs);
    for (const workflow of record.workflows)
        consider(workflow.evidence_refs);
    for (const trace of record.traces)
        consider([trace.evidence_id]);
    for (const node of record.graph.nodes)
        consider(node.evidence_refs);
    for (const edge of record.graph.edges)
        consider(edge.evidence_refs);
    const unresolved = [...referenced].filter((id) => !known.has(id)).sort();
    return {
        reference_scope: "findings, observations, features, workflows, traces and graph references",
        referenced_evidence_count: referenced.size,
        stored_evidence_count: known.size,
        unresolved_evidence_count: unresolved.length,
        unresolved_evidence_refs: unresolved.slice(0, 50),
        unresolved_note: unresolved.length === 0
            ? "Every referenced Evidence ID resolves to a stored Evidence reference."
            : record.evidence_truncated > 0
                ? "Some references may point to Evidence omitted by the configured evidence-index limit; the truncation counter records that condition."
                : "A referenced Evidence ID is not present in the stored index. Treat dependent statements as unverified.",
    };
};
export class ReaderService {
    #config;
    #client;
    #store;
    #analysisQueue = Promise.resolve();
    #locks = new Map();
    constructor(options = {}) {
        this.#config = options.config ?? config;
        this.#client = options.client ?? new ReaMcpClient({ config: this.#config });
        this.#store = options.store ?? new AnalysisStore({ config: this.#config });
    }
    get client() {
        return this.#client;
    }
    get store() {
        return this.#store;
    }
    async capabilities(options = {}) {
        const report = await inspectCapabilities(this.#client, {
            probeApktool: true,
            signal: options.signal,
        });
        return {
            ...report,
            reader: {
                name: READER_NAME,
                version: READER_VERSION,
                static_only: true,
                tested_rea_version: TESTED_REA_VERSION,
                state_directory: this.#config.stateDir,
                reports_directory: this.#config.reportsDir,
            },
            checked_at: new Date().toISOString(),
        };
    }
    async listAnalyses(options = {}) {
        const records = await this.#store.list(options.limit ?? 50);
        return {
            analyses: records.map((record) => recordSummary(record)),
            count: records.length,
            state_directory: this.#store.directory,
        };
    }
    async analyze(request, options = {}) {
        const identity = await validateApkPath(request.path);
        if (options.signal?.aborted === true) {
            throw new ReaderError("REA_ANALYSIS_FAILED", "Analysis was cancelled before it started.");
        }
        return this.#withAnalysisQueue(async () => {
            if (options.signal?.aborted === true) {
                throw new ReaderError("REA_ANALYSIS_FAILED", "Analysis was cancelled before it started.");
            }
            return this.#analyzeAdmitted(identity, request, options);
        });
    }
    async summary(analysisId) {
        const record = await this.#store.get(analysisId);
        return recordSummary(record);
    }
    async components(analysisId, query = {}) {
        const record = await this.#store.get(analysisId);
        const search = query.search?.trim().toLowerCase() ?? "";
        const filtered = record.components.filter((component) => {
            if (query.kind !== undefined && component.kind !== query.kind)
                return false;
            if (query.exported !== undefined) {
                const exported = component.exported === true ||
                    (component.exported === null && component.exported_default === true);
                if (exported !== query.exported)
                    return false;
            }
            if (query.missing_permission === true &&
                !(component.permission === null && component.permission_source !== "declared")) {
                return false;
            }
            if (search.length > 0 &&
                !component.name.toLowerCase().includes(search) &&
                !(component.authorities ?? []).some((authority) => authority.toLowerCase().includes(search))) {
                return false;
            }
            return true;
        });
        const page = pageOf(filtered, query.offset ?? 0, clamp(query.limit, 50, 1, 200));
        return {
            analysis_id: analysisId,
            coverage: record.components_coverage,
            filters: {
                search: search.length === 0 ? null : search,
                kind: query.kind ?? null,
                exported: query.exported ?? null,
                missing_permission: query.missing_permission ?? null,
            },
            total: page.total,
            offset: page.offset,
            limit: page.limit,
            next_offset: page.next_offset,
            components: page.items,
            evidence_refs: uniqueStrings(page.items.map((component) => component.evidence_id)),
            note: record.components_coverage.note,
        };
    }
    async findings(analysisId, query = {}) {
        const record = await this.#store.get(analysisId);
        const filtered = sortFindings(record.findings).filter((finding) => (query.category === undefined || finding.category === query.category) &&
            (query.priority === undefined || finding.review_priority === query.priority) &&
            (query.kind === undefined || finding.kind === query.kind));
        const page = pageOf(filtered, query.offset ?? 0, clamp(query.limit, 25, 1, 100));
        return {
            analysis_id: analysisId,
            counts: {
                findings: record.findings.length,
                high: record.findings.filter((item) => item.review_priority === "high").length,
                medium: record.findings.filter((item) => item.review_priority === "medium").length,
                low: record.findings.filter((item) => item.review_priority === "low").length,
                observations: record.observations.length,
                unknowns: record.unknowns.length,
                limitations: record.limitations.length,
                next_investigations: record.next_investigations.length,
            },
            total: page.total,
            offset: page.offset,
            limit: page.limit,
            next_offset: page.next_offset,
            findings: page.items,
            observations: query.include_observations === true
                ? record.observations.slice(0, 50)
                : record.observations.slice(0, 10),
            observations_truncated: query.include_observations === true
                ? Math.max(0, record.observations.length - 50)
                : Math.max(0, record.observations.length - 10),
            limitations: record.limitations,
            unknowns: record.unknowns,
            next_investigations: record.next_investigations,
            integrity: integrityOf(record),
        };
    }
    async features(analysisId, query = {}) {
        const record = await this.#store.get(analysisId);
        const filtered = record.features.filter((feature) => query.status === undefined || feature.status === query.status);
        const page = pageOf(filtered, query.offset ?? 0, clamp(query.limit, 10, 1, 50));
        return {
            analysis_id: analysisId,
            total: page.total,
            offset: page.offset,
            limit: page.limit,
            next_offset: page.next_offset,
            features: page.items,
            evidence_refs: uniqueStrings(page.items.flatMap((feature) => feature.evidence_refs)),
            note: "Feature status is a static-candidate assessment. Supported means candidate code exists; it does not establish runtime execution, reachability or user-visible behavior.",
        };
    }
    async evidence(analysisId, query = {}) {
        const record = await this.#store.get(analysisId);
        const filtered = record.evidence.filter((item) => (query.tool === undefined || item.upstream_tool === query.tool) &&
            (query.evidence_id === undefined || item.evidence_id === query.evidence_id));
        const page = pageOf(filtered, query.offset ?? 0, clamp(query.limit, 25, 1, 100));
        return {
            analysis_id: analysisId,
            total: page.total,
            offset: page.offset,
            limit: page.limit,
            next_offset: page.next_offset,
            evidence: page.items,
            evidence_truncated: record.evidence_truncated,
            integrity: integrityOf(record),
            note: "Evidence records preserve upstream IDs, producing tool, provider identity, subject SHA-256, parent linkage, limitations and recorded locations. Raw upstream payloads remain in the producing REA session and are not duplicated here.",
        };
    }
    async graph(analysisId, query = {}) {
        const record = await this.#store.get(analysisId);
        const nodes = record.graph.nodes.filter((node) => (query.node_type === undefined || node.type === query.node_type) &&
            (query.node_id === undefined || node.node_id === query.node_id));
        const nodePage = pageOf(nodes, query.offset ?? 0, clamp(query.limit, 25, 1, 200));
        const visible = new Set(nodePage.items.map((node) => node.node_id));
        const edges = record.graph.edges.filter((edge) => (query.edge_kind === undefined || edge.kind === query.edge_kind) &&
            (query.node_id === undefined ||
                edge.from === query.node_id ||
                edge.to === query.node_id) &&
            (query.node_id !== undefined ||
                query.node_type === undefined ||
                visible.has(edge.from) ||
                visible.has(edge.to)));
        const edgePage = pageOf(edges, query.edge_offset ?? 0, clamp(query.edge_limit, 50, 1, 500));
        return {
            analysis_id: analysisId,
            counts: {
                nodes: record.graph.nodes.length,
                edges: record.graph.edges.length,
                truncated_nodes: record.graph.truncated_nodes,
                truncated_edges: record.graph.truncated_edges,
            },
            nodes: {
                total: nodePage.total,
                offset: nodePage.offset,
                limit: nodePage.limit,
                next_offset: nodePage.next_offset,
                items: nodePage.items,
            },
            edges: {
                total: edgePage.total,
                offset: edgePage.offset,
                limit: edgePage.limit,
                next_offset: edgePage.next_offset,
                items: edgePage.items,
            },
            note: "Nodes and edges are paginated independently. With node_id, only incident edges are returned; with node_type, edges touching the visible node page are returned. Every edge is a static derivation or fact sourced from the listed Evidence. Runtime calls, reflection and dynamic dispatch are explicitly not inferred.",
        };
    }
    async classes(analysisId, query = {}) {
        const record = await this.#store.get(analysisId);
        const search = query.search?.trim().toLowerCase() ?? "";
        const offset = clamp(query.offset, 0, 0, 100_000);
        const limit = clamp(query.limit, 25, 1, 100);
        const filtered = record.classes.filter((item) => search.length === 0 || item.class_name.toLowerCase().includes(search));
        const page = pageOf(filtered, offset, limit);
        const methodsPage = pageOf(record.methods.filter((item) => search.length === 0 || item.class_name.toLowerCase().includes(search)), offset, limit);
        const tracesPage = pageOf(record.traces.filter((item) => search.length === 0 || item.class_name.toLowerCase().includes(search)), offset, limit);
        return {
            analysis_id: analysisId,
            total: page.total,
            offset: page.offset,
            limit: page.limit,
            next_offset: page.next_offset,
            classes: page.items.map((item) => ({
                class_name: item.class_name,
                method_count: item.method_count,
                methods_returned: item.methods.length,
                fields: item.fields.length,
                inner_classes: item.inner_classes.length,
                evidence_id: item.evidence_id,
            })),
            methods_total: methodsPage.total,
            methods_next_offset: methodsPage.next_offset,
            methods: methodsPage.items.map((item) => ({
                class_name: item.class_name,
                method_name: item.method_name,
                overload_index: item.overload_index,
                body_status: item.body_status,
                representation: item.representation,
                evidence_id: item.evidence_id,
            })),
            traces_total: tracesPage.total,
            traces_next_offset: tracesPage.next_offset,
            traces: tracesPage.items.map((trace) => ({
                class_name: trace.class_name,
                method_name: trace.method_name,
                total: trace.total,
                evidence_id: trace.evidence_id,
            })),
            note: "Only explicitly inspected classes, methods and traces are listed; all three arrays share the search/offset/limit page. Absence from this list is not absence from the APK.",
        };
    }
    async inspectClass(analysisId, className, options = {}) {
        return this.#withAnalysisLock(analysisId, async () => {
            const record = await this.#store.get(analysisId);
            const draft = await this.#draftFor(record, options);
            const inspection = await this.#fetchClass(draft, className, {
                signal: options.signal,
                methodLimit: clamp(options.method_limit, 200, 1, 500),
                includeFields: options.include_fields === true,
            });
            draft.addClass(inspection);
            this.#rebuild(draft);
            await this.#save(draft);
            return {
                analysis_id: analysisId,
                class: inspection,
                evidence_refs: evidenceIds([inspection.evidence_id], inspection.methods.map(() => inspection.evidence_id)),
                static_only: true,
                coverage_note: "This class inventory is complete only for the selected class and the method/field page limits requested; absence of a member from a bounded page is not proof of absence.",
            };
        });
    }
    async inspectMethod(analysisId, className, methodName, options = {}) {
        return this.#withAnalysisLock(analysisId, async () => {
            const record = await this.#store.get(analysisId);
            const draft = await this.#draftFor(record, options);
            const inspection = await this.#fetchMethod(draft, className, methodName, {
                signal: options.signal,
                overloadIndex: options.overload_index ?? null,
            });
            draft.addMethod(inspection);
            this.#rebuild(draft);
            await this.#save(draft);
            return {
                analysis_id: analysisId,
                method: inspection,
                evidence_refs: [inspection.evidence_id],
                static_only: true,
                note: "Decompiled source is static evidence. It does not establish runtime execution, branch coverage or dynamic dispatch.",
            };
        });
    }
    async traceReferences(analysisId, className, options = {}) {
        return this.#withAnalysisLock(analysisId, async () => {
            const record = await this.#store.get(analysisId);
            const draft = await this.#draftFor(record, options);
            const trace = await this.#fetchTrace(draft, className, {
                signal: options.signal,
                methodName: options.method_name ?? null,
                overloadIndex: options.overload_index ?? null,
                referenceLimit: clamp(options.reference_limit, 200, 1, 500),
            });
            draft.addTrace(trace);
            this.#rebuild(draft);
            await this.#save(draft);
            return {
                analysis_id: analysisId,
                trace,
                evidence_refs: [trace.evidence_id],
                note: "Reference totals count static using nodes. Reflection, JNI, service locators and runtime dispatch are not inferred.",
            };
        });
    }
    async traceWorkflow(analysisId, targetClass, options = {}) {
        return this.#withAnalysisLock(analysisId, async () => {
            const record = await this.#store.get(analysisId);
            const draft = await this.#draftFor(record, options);
            const workflow = await this.#buildWorkflow(draft, targetClass, {
                signal: options.signal,
                targetMethod: options.target_method ?? null,
                overloadIndex: options.overload_index ?? null,
                maxDepth: clamp(options.max_depth, 2, 1, 4),
                maxNodes: clamp(options.max_nodes, 24, 1, 100),
                onProgress: options.onProgress,
            });
            draft.addWorkflow(workflow);
            this.#rebuild(draft);
            await this.#save(draft);
            return {
                analysis_id: analysisId,
                workflow,
                evidence_refs: workflow.evidence_refs,
                note: "The workflow is a reverse static reference chain, not a runtime call trace. Depth and width are bounded; truncation is reported explicitly.",
            };
        });
    }
    async investigateFeature(analysisId, question, options = {}) {
        return this.#withAnalysisLock(analysisId, async () => {
            const record = await this.#store.get(analysisId);
            const draft = await this.#draftFor(record, options);
            const feature = await this.#discoverFeature(draft, question, {
                signal: options.signal,
                maxClasses: clamp(options.max_inspected_classes, 6, 1, 25),
                maxMethods: clamp(options.max_inspected_methods, 8, 0, 50),
                onProgress: options.onProgress,
            });
            draft.addFeature(feature);
            this.#rebuild(draft);
            await this.#save(draft);
            return {
                analysis_id: analysisId,
                feature,
                evidence_refs: feature.evidence_refs,
                note: "Candidate discovery is name- and method-heuristic based. Obfuscation, reflection and dynamic registration can hide feature code.",
            };
        });
    }
    async search(analysisId, query, options = {}) {
        return this.#withAnalysisLock(analysisId, async () => {
            const record = await this.#store.get(analysisId);
            const draft = await this.#draftFor(record, options);
            const facts = await this.#searchClasses(draft, query, clamp(options.offset, 0, 0, 100_000), clamp(options.limit, 50, 1, 200), options.signal);
            await this.#save(draft);
            return {
                analysis_id: analysisId,
                query,
                total_classes: facts.total_classes,
                matches: facts.matches,
                next_offset: facts.next_offset,
                duplicate_names: facts.duplicate_names,
                evidence_id: facts.evidence_id,
                coverage: facts.next_offset === null
                    ? "complete-within-query"
                    : "partial-page; request the next offset for more matches",
                note: "Search matches case-sensitive top-level class-name substrings. A match is not evidence of feature implementation or runtime use.",
            };
        });
    }
    async report(analysisId, format, options = {}) {
        const record = await this.#store.get(analysisId);
        const dossier = buildDossier(record);
        const overview = buildDossierOverview(dossier);
        const reportSummary = {
            report_schema_version: dossier.report_schema_version,
            generated_at: dossier.generated_at,
            generator: dossier.generator,
            analysis_id: analysisId,
            target: dossier.target,
            counts: dossier.counts,
            coverage: dossier.coverage,
            findings: dossier.findings.counts,
            components: {
                coverage: dossier.components.coverage,
                exported_count: dossier.components.exported_count,
                exported_without_permission: dossier.components.exported_without_permission,
            },
            integrity: dossier.integrity,
            disclaimer: dossier.disclaimer,
        };
        if (format === "summary") {
            return {
                analysis_id: analysisId,
                format,
                dossier: overview,
                report_path: null,
                written: false,
            };
        }
        if (format === "json") {
            const content = `${JSON.stringify({
                report_schema_version: "1.0",
                generated_at: new Date().toISOString(),
                generator: { name: READER_NAME, version: READER_VERSION, static_only: true },
                analysis: record,
                dossier,
            }, null, 2)}\n`;
            const reportBytes = Buffer.byteLength(content, "utf8");
            const reportSha256 = sha256Text(content);
            if (options.write === false) {
                return {
                    analysis_id: analysisId,
                    format,
                    report_path: null,
                    written: false,
                    report_bytes: reportBytes,
                    report_sha256: reportSha256,
                    dossier: overview,
                    content_omitted: true,
                    note: "The full JSON report contains the complete analysis record and evidence index and is too large for an inline MCP response. Set write=true to persist it and read report_path, or request format=summary for this overview.",
                };
            }
            const path = await writeReportFile({
                reportsDir: this.#config.reportsDir,
                analysisId,
                extension: "json",
                content,
            });
            return {
                analysis_id: analysisId,
                format,
                report_path: path,
                written: true,
                report_bytes: reportBytes,
                report_sha256: reportSha256,
                dossier: overview,
                note: "Full JSON report persisted with the complete analysis record, evidence index and dossier. The inline dossier is a summary-first overview.",
            };
        }
        const markdown = renderMarkdown(record, dossier);
        const reportBytes = Buffer.byteLength(markdown, "utf8");
        const reportSha256 = sha256Text(markdown);
        if (options.write === false) {
            const budget = Math.max(2_000, this.#config.maxOutputChars - 5_000);
            const included = markdown.length <= budget ? markdown : `${markdown.slice(0, budget)}\n… [Markdown truncated; set write=true for the complete report]`;
            return {
                analysis_id: analysisId,
                format,
                report_path: null,
                written: false,
                report_bytes: reportBytes,
                report_sha256: reportSha256,
                content_length: markdown.length,
                content_truncated: included.length < markdown.length,
                markdown: included,
                summary: reportSummary,
                note: "Markdown was rendered without writing a file. When it exceeds NEXREA_MAX_OUTPUT_CHARS it is truncated here; set write=true to persist the complete report.",
            };
        }
        const path = await writeReportFile({
            reportsDir: this.#config.reportsDir,
            analysisId,
            extension: "md",
            content: markdown,
        });
        return {
            analysis_id: analysisId,
            format,
            report_path: path,
            written: true,
            report_bytes: reportBytes,
            report_sha256: reportSha256,
            dossier: overview,
            note: "Full Markdown report persisted. Read report_path for the complete dossier; the inline dossier is a summary-first overview.",
        };
    }
    async close() {
        await this.#client.close();
    }
    async #analyzeAdmitted(identity, request, options) {
        const profile = request.profile ?? "quick";
        const question = request.question?.trim() ?? "";
        const includeResources = request.include_resources ?? profile === "deep";
        const includeSignature = request.include_signature ?? true;
        const includeNative = request.include_native ?? profile === "deep";
        const includeFlutter = request.include_flutter ?? true;
        const includeGraph = request.include_graph ?? true;
        const maxComponents = clamp(request.max_components, profile === "deep" ? 1000 : 250, 1, 5000);
        const maxClasses = clamp(request.max_inspected_classes, profile === "deep" ? 15 : 5, 0, 25);
        const maxMethods = clamp(request.max_inspected_methods, profile === "deep" ? 20 : 6, 0, 50);
        const catalog = await this.#client.ensureConnected();
        const compatibility = buildCompatibilityReport(catalog);
        assertCompatible(compatibility);
        const draft = new AnalysisDraft({
            identity,
            catalog,
            profile,
            question: question.length === 0 ? null : question,
            config: this.#config,
        });
        for (const [id, label] of PLAN)
            draft.addPlanStep(id, label);
        const total = draft.plan.length;
        const emit = (message) => {
            const completed = draft.plan.filter((step) => step.status !== "pending" && step.status !== "running").length;
            options.onProgress?.({ progress: completed, total, message });
        };
        const stepStart = new Map();
        const begin = (id) => {
            stepStart.set(id, Date.now());
            draft.setPlanStep(id, "running", null);
            emit(`${draft.plan.find((step) => step.id === id)?.label ?? id}`);
        };
        const end = (id, status, detail, refs = []) => {
            draft.setPlanStep(id, status, detail, refs, Date.now() - (stepStart.get(id) ?? Date.now()));
            emit(detail);
        };
        try {
            begin("validate");
            end("validate", "complete", `Admitted ${identity.filename} (${identity.bytes} bytes, SHA-256 ${identity.sha256}).`);
            begin("connect");
            end("connect", "complete", `Connected to ${catalog.server.name} ${catalog.server.version}: ${catalog.tool_count} tools; ${compatibility.required.filter((item) => item.present).length}/${compatibility.required.length} required Android tools verified.`);
            begin("package");
            const packageEvidence = await this.#evidence(draft, "inspect_android_package", { path: identity.resolved_path, detail: "summary" }, options, true);
            const pkg = packageFacts(packageEvidence);
            if (pkg === null) {
                throw new ReaderError("REA_TOOL_SCHEMA_CHANGED", "inspect_android_package returned no package summary facts.", { details: { evidence_id: packageEvidence.evidenceId } });
            }
            draft.package = pkg;
            end("package", "complete", `${pkg.package_name ?? "unknown package"} ${pkg.version_name ?? ""} (minSdk ${pkg.min_sdk ?? "?"}, targetSdk ${pkg.target_sdk ?? "?"}); ${pkg.permissions.length} permissions, ${pkg.class_count ?? "unknown"} classes.`, [packageEvidence.evidenceId]);
            begin("components");
            await this.#collectComponents(draft, pkg, maxComponents, options);
            end("components", draft.components_coverage.status === "complete" ? "complete" : "partial", draft.components_coverage.note, uniqueStrings(draft.components.map((component) => component.evidence_id)));
            begin("signature");
            if (!includeSignature) {
                end("signature", "skipped", "Signing-block inspection was not requested.");
            }
            else if (!this.#hasTool(catalog, "inspect_apk_signature")) {
                draft.addDiagnostic({
                    code: "REA_REQUIRED_TOOL_MISSING",
                    message: "inspect_apk_signature is not exposed by the connected REA server.",
                    tool: "inspect_apk_signature",
                    retryable: false,
                    remediation: "Upgrade REA or disable signature inspection explicitly.",
                });
                end("signature", "skipped", "Signing-block inspection is unavailable.");
            }
            else {
                const parsed = await this.#optionalEvidence(draft, "inspect_apk_signature", { path: identity.resolved_path, detail: "summary" }, options);
                if (parsed !== null) {
                    const facts = signatureFacts(parsed);
                    if (facts === null) {
                        draft.addDiagnostic({
                            code: "REA_TOOL_SCHEMA_CHANGED",
                            message: "inspect_apk_signature returned an unrecognized summary.",
                            tool: "inspect_apk_signature",
                            retryable: false,
                            remediation: null,
                        });
                        end("signature", "partial", "Signing metadata was not parsable.");
                    }
                    else {
                        draft.signature = facts;
                        end("signature", "complete", `Signing schemes: ${Object.entries(facts.schemes)
                            .filter(([, value]) => isRecord(value) && value.present === true)
                            .map(([name]) => name)
                            .join(", ") || "none observed"}; not cryptographically verified.`, [facts.evidence_id].filter((id) => id !== null));
                    }
                }
                else {
                    end("signature", "partial", "Signing inspection was unavailable; see diagnostics.");
                }
            }
            begin("inventory");
            let inventory = null;
            if (!this.#hasTool(catalog, "inspect_artifact")) {
                draft.addDiagnostic({
                    code: "REA_REQUIRED_TOOL_MISSING",
                    message: "inspect_artifact is not exposed; container inventory and graph projection are limited.",
                    tool: "inspect_artifact",
                    retryable: false,
                    remediation: "Upgrade REA to a release that exposes artifact inspection.",
                });
                end("inventory", "skipped", "Artifact inventory is unavailable.");
            }
            else {
                inventory = await this.#optionalEvidence(draft, "inspect_artifact", { path: identity.resolved_path, detail: "summary" }, options);
                end("inventory", inventory === null ? "partial" : "complete", inventory === null
                    ? "Artifact inventory was unavailable; see diagnostics."
                    : `Inventory Evidence ${inventory.evidenceId} recorded.`, inventory === null ? [] : [inventory.evidenceId]);
            }
            begin("graph");
            if (!includeGraph) {
                end("graph", "skipped", "Application graph projection was not requested.");
            }
            else if (!this.#hasTool(catalog, "project_android_application_graph")) {
                draft.addDiagnostic({
                    code: "REA_REQUIRED_TOOL_MISSING",
                    message: "project_android_application_graph is not exposed.",
                    tool: "project_android_application_graph",
                    retryable: false,
                    remediation: null,
                });
                end("graph", "skipped", "Application graph projection is unavailable.");
            }
            else if (inventory === null) {
                end("graph", "skipped", "Graph projection requires retained inventory Evidence.");
            }
            else {
                const parsed = await this.#optionalEvidence(draft, "project_android_application_graph", {
                    inventory_evidence: [
                        { kind: "retained-evidence", evidence_id: inventory.retainedEvidenceId },
                    ],
                }, options);
                if (parsed === null) {
                    end("graph", "partial", "Graph projection was unavailable; see diagnostics.");
                }
                else {
                    const projection = androidGraphProjection(parsed);
                    if (projection === null) {
                        draft.addDiagnostic({
                            code: "REA_TOOL_SCHEMA_CHANGED",
                            message: "project_android_application_graph returned an unrecognized projection.",
                            tool: "project_android_application_graph",
                            retryable: false,
                            remediation: null,
                        });
                        end("graph", "partial", "Graph projection could not be parsed.");
                    }
                    else {
                        draft.projection = projection;
                        this.#mergeNativeFromProjection(draft);
                        end("graph", "complete", `${projection.dexEntries.length} DEX, ${projection.nativeLibraries.length} native librar${projection.nativeLibraries.length === 1 ? "y" : "ies"}, ${projection.resourceEntries.length} resource entr${projection.resourceEntries.length === 1 ? "y" : "ies"}.`, [projection.evidenceId]);
                    }
                }
            }
            begin("flutter");
            if (!includeFlutter) {
                end("flutter", "skipped", "Flutter identification was not requested.");
            }
            else if (!this.#hasTool(catalog, "identify_flutter_build")) {
                draft.addDiagnostic({
                    code: "REA_REQUIRED_TOOL_MISSING",
                    message: "identify_flutter_build is not exposed.",
                    tool: "identify_flutter_build",
                    retryable: false,
                    remediation: null,
                });
                end("flutter", "skipped", "Flutter identification is unavailable.");
            }
            else {
                const parsed = await this.#optionalEvidence(draft, "identify_flutter_build", { path: identity.resolved_path }, options);
                const facts = parsed === null ? null : flutterFacts(parsed);
                if (facts === null) {
                    end("flutter", "partial", "Flutter identification was unavailable.");
                }
                else {
                    draft.flutter = facts;
                    end("flutter", "complete", facts.detected
                        ? `Flutter detected (${facts.abis.join(", ") || "ABI not reported"}).`
                        : "No Flutter AOT indicators detected.", facts.evidence_id === null ? [] : [facts.evidence_id]);
                }
            }
            begin("resources");
            if (!includeResources) {
                end("resources", "skipped", "Resource decoding was not requested.");
            }
            else if (!this.#hasTool(catalog, "decode_android_resources")) {
                draft.addDiagnostic({
                    code: "REA_REQUIRED_TOOL_MISSING",
                    message: "decode_android_resources is not exposed.",
                    tool: "decode_android_resources",
                    retryable: false,
                    remediation: "Upgrade REA or run without resources.",
                });
                end("resources", "skipped", "Resource decoding is unavailable.");
            }
            else {
                const parsed = await this.#optionalEvidence(draft, "decode_android_resources", {
                    path: identity.resolved_path,
                    include_strings: true,
                    string_limit: 50,
                    max_total_strings: 5_000,
                    detail: "summary",
                }, options);
                if (parsed === null) {
                    end("resources", "partial", "Resource decoding was unavailable; see diagnostics.");
                }
                else {
                    const facts = resourceFacts(parsed);
                    if (facts === null) {
                        draft.addDiagnostic({
                            code: "REA_TOOL_SCHEMA_CHANGED",
                            message: "decode_android_resources returned an unrecognized summary.",
                            tool: "decode_android_resources",
                            retryable: false,
                            remediation: null,
                        });
                        end("resources", "partial", "Resource facts could not be parsed.");
                    }
                    else {
                        const samples = await this.#resourceSamples(draft, parsed, options);
                        draft.resources =
                            samples.length === 0 ? facts : { ...facts, sample_strings: samples };
                        end("resources", facts.status.startsWith("complete") ? "complete" : "partial", `${facts.string_count ?? "unknown"} string entries across ${facts.table_count ?? "unknown"} table(s), ${facts.locales.length} locale(s).`, [facts.evidence_id].filter((id) => id !== null));
                    }
                }
            }
            begin("native");
            if (!includeNative) {
                end("native", "skipped", "JNI/native inspection was not requested.");
            }
            else if (!this.#hasTool(catalog, "inspect_android_jni_bindings")) {
                draft.addDiagnostic({
                    code: "REA_REQUIRED_TOOL_MISSING",
                    message: "inspect_android_jni_bindings is not exposed.",
                    tool: "inspect_android_jni_bindings",
                    retryable: false,
                    remediation: null,
                });
                end("native", "skipped", "JNI/native inspection is unavailable.");
            }
            else {
                const parsed = await this.#optionalEvidence(draft, "inspect_android_jni_bindings", { path: identity.resolved_path, detail: "summary" }, options);
                const facts = parsed === null ? null : nativeFacts(parsed);
                if (facts === null) {
                    end("native", "partial", "JNI/native inspection was unavailable.");
                }
                else {
                    this.#mergeNative(draft, facts);
                    end("native", "complete", `${facts.declarations ?? 0} declaration(s), ${facts.libraries ?? 0} librar${facts.libraries === 1 ? "y" : "ies"}, ${facts.bindings ?? 0} binding(s).`, facts.evidence_ids);
                }
            }
            begin("features");
            if (question.length === 0) {
                end("features", "skipped", "No feature question was supplied.");
            }
            else if (maxClasses === 0) {
                end("features", "skipped", "Feature class inspection budget is zero.");
            }
            else if (!this.#hasTool(catalog, "search_android_classes")) {
                end("features", "skipped", "Class search is unavailable.");
            }
            else {
                const feature = await this.#discoverFeature(draft, question, {
                    signal: options.signal,
                    maxClasses,
                    maxMethods,
                    onProgress: options.onProgress,
                });
                draft.addFeature(feature);
                end("features", feature.status === "unknown" ? "partial" : "complete", `${feature.status}: ${feature.summary}`, feature.evidence_refs);
            }
            begin("finalize");
            this.#rebuild(draft);
            draft.status = draft.diagnostics.length === 0 ? "complete" : "partial";
            end("finalize", "complete", "Findings, provenance graph and summary assembled and persisted.");
            await this.#save(draft);
            const record = draft.toRecord();
            return {
                analysis_id: record.analysis_id,
                status: record.status,
                summary: recordSummary(record),
                diagnostics: record.diagnostics,
                next: "Use nexrea_summary, nexrea_findings, nexrea_features or nexrea_report to page results. Inspect only classes/methods you need; the APK was not executed.",
            };
        }
        catch (error) {
            const readerError = isReaderError(error)
                ? error
                : new ReaderError("INTERNAL_ERROR", `Analysis failed: ${errorMessage(error)}`, {
                    cause: error,
                    retryable: false,
                });
            draft.addDiagnostic(diagnosticFromError(readerError, null));
            draft.status = options.signal?.aborted === true ? "cancelled" : "failed";
            this.#rebuild(draft);
            await this.#save(draft).catch(() => undefined);
            throw readerError;
        }
    }
    async #collectComponents(draft, pkg, maxComponents, options) {
        const catalog = await this.#client.ensureConnected();
        const parent = pkg.retained_evidence_id;
        if (!this.#hasTool(catalog, "inspect_analysis_view")) {
            draft.components_coverage = {
                status: "not-requested",
                returned: 0,
                total: pkg.component_counts === null ? null : Object.values(pkg.component_counts).reduce((sum, value) => sum + value, 0),
                note: "REA did not expose inspect_analysis_view, so component declarations could not be paged from the retained manifest projection. Counts come from the package summary only.",
            };
            draft.addDiagnostic({
                code: "REA_REQUIRED_TOOL_MISSING",
                message: "inspect_analysis_view is not exposed; component rows cannot be paged.",
                tool: "inspect_analysis_view",
                retryable: false,
                remediation: "Upgrade REA to a release that exposes retained analysis views.",
            });
            return;
        }
        if (parent === null) {
            draft.components_coverage = {
                status: "unknown",
                returned: 0,
                total: null,
                note: "The package summary did not expose retained Evidence for component paging.",
            };
            return;
        }
        const limit = Math.min(200, Math.max(1, maxComponents));
        const seen = new Map();
        let offset = 0;
        let total = null;
        let pages = 0;
        let exhausted = false;
        let pagingFailed = false;
        let budgetReached = false;
        while (seen.size < maxComponents && pages < 30) {
            if (options.signal?.aborted === true) {
                throw new ReaderError("REA_ANALYSIS_FAILED", "Component paging was cancelled.");
            }
            let parsed;
            try {
                parsed = await this.#evidence(draft, "inspect_analysis_view", {
                    source: { kind: "retained-evidence", evidence_id: parent },
                    view: {
                        kind: "android",
                        facet: "components",
                        offset,
                        limit,
                        fields: [...COMPONENT_FIELDS],
                    },
                }, options, false);
            }
            catch (error) {
                if (isFatal(error, options.signal))
                    throw error;
                draft.addDiagnostic(diagnosticFromError(isReaderError(error)
                    ? error
                    : new ReaderError("REA_ANALYSIS_PARTIAL", errorMessage(error)), "inspect_analysis_view"));
                pagingFailed = true;
                break;
            }
            pages += 1;
            const page = componentsFromEvidence(parsed);
            total = page.total ?? total;
            const remaining = Math.max(0, maxComponents - seen.size);
            const accepted = page.components.slice(0, remaining);
            for (const component of accepted) {
                const key = `${component.kind}:${component.name}`;
                if (!seen.has(key))
                    seen.set(key, component);
            }
            const normalized = parsed.normalized;
            const coverage = normalized !== null && isRecord(normalized.coverage) ? normalized.coverage : null;
            const next = coverage === null ? null : asNumber(coverage.next_offset);
            if (page.components.length > accepted.length) {
                budgetReached = true;
                break;
            }
            if (page.components.length === 0 || next === null) {
                exhausted = true;
                break;
            }
            offset = next;
        }
        if (!exhausted && !pagingFailed)
            budgetReached = true;
        const components = [...seen.values()];
        draft.components = components;
        const complete = exhausted &&
            !budgetReached &&
            (total === null || components.length >= total);
        draft.components_coverage = {
            status: complete ? "complete" : "partial",
            returned: components.length,
            total,
            note: complete
                ? `Read all ${components.length} projected component declaration(s)${total === null ? "" : ` of ${total}`}.`
                : pagingFailed
                    ? `Read ${components.length} of ${total ?? "unknown"} projected component declaration(s) before an upstream page failed; see diagnostics. Absence of a component here is not proof of absence.`
                    : budgetReached
                        ? `Read ${components.length} of ${total ?? "unknown"} projected component declaration(s); the configured component budget${maxComponents === 1 ? "" : ` (${maxComponents})`} was reached. Absence of a component here is not proof of absence.`
                        : `Read ${components.length} of ${total ?? "unknown"} projected component declaration(s). The upstream page limit was reached; absence of a component here is not proof of absence.`,
        };
    }
    async #resourceSamples(draft, parsed, options) {
        const catalog = await this.#client.ensureConnected();
        if (!this.#hasTool(catalog, "inspect_analysis_view"))
            return [];
        try {
            const view = await this.#evidence(draft, "inspect_analysis_view", {
                source: { kind: "retained-evidence", evidence_id: parsed.retainedEvidenceId },
                view: { kind: "android-resources", facet: "strings", offset: 0, limit: 50 },
            }, options, false);
            const normalized = view.normalized;
            if (normalized === null)
                return [];
            const items = asArray(normalized.items).filter(isRecord);
            return items.slice(0, 50).map((item) => ({
                name: asString(item.name),
                value: asString(item.value),
                locale: asString(item.locale),
            }));
        }
        catch (error) {
            if (isFatal(error, options.signal))
                throw error;
            draft.addDiagnostic(diagnosticFromError(isReaderError(error)
                ? error
                : new ReaderError("REA_ANALYSIS_PARTIAL", errorMessage(error)), "inspect_analysis_view"));
            return [];
        }
    }
    #mergeNativeFromProjection(draft) {
        const projection = draft.projection;
        if (projection === null)
            return;
        const base = draft.native;
        draft.native = {
            declarations: base?.declarations ?? null,
            libraries: base?.libraries ?? projection.nativeLibraries.length,
            candidates: base?.candidates ?? null,
            bindings: base?.bindings ?? null,
            library_names: base?.library_names ?? [],
            native_libraries_from_inventory: projection.nativeLibraries,
            dex_entries: projection.dexEntries,
            runtime_families: projection.runtimeFamilies,
            evidence_ids: uniqueStrings([...(base?.evidence_ids ?? []), projection.evidenceId]),
            limitations: uniqueStrings([
                ...(base?.limitations ?? []),
                "Container inventory proves entry presence, not native loading or execution.",
            ]),
        };
    }
    #mergeNative(draft, facts) {
        const projection = draft.projection;
        draft.native = {
            ...facts,
            native_libraries_from_inventory: projection?.nativeLibraries ?? [],
            dex_entries: projection?.dexEntries ?? [],
            runtime_families: projection?.runtimeFamilies ?? [],
            evidence_ids: uniqueStrings([
                ...facts.evidence_ids,
                ...(projection === null ? [] : [projection.evidenceId]),
            ]),
        };
    }
    async #discoverFeature(draft, question, options) {
        const terms = extractSearchTerms(question);
        const searchTerms = terms.class_hint === null
            ? terms.terms.filter((term) => term.weight >= 2).slice(0, 4)
            : [terms.terms.find((term) => term.term === terms.class_hint) ?? {
                    term: terms.class_hint,
                    weight: 10,
                    source: "class-hint",
                }];
        const matchEvidence = [];
        const matches = new Set();
        for (const term of searchTerms) {
            const variants = [
                term.term,
                `${term.term.charAt(0).toUpperCase()}${term.term.slice(1)}`,
            ].filter((value, index, values) => values.indexOf(value) === index);
            for (const variant of variants) {
                try {
                    const facts = await this.#searchClasses(draft, variant, 0, 100, options.signal);
                    matchEvidence.push(facts.evidence_id);
                    for (const match of facts.matches)
                        matches.add(match);
                }
                catch (error) {
                    if (isFatal(error, options.signal))
                        throw error;
                    draft.addDiagnostic(diagnosticFromError(isReaderError(error)
                        ? error
                        : new ReaderError("REA_ANALYSIS_PARTIAL", errorMessage(error)), "search_android_classes"));
                }
            }
        }
        const componentCandidates = draft.components
            .map((component) => component.target_activity ?? component.name)
            .filter((name) => name.includes("."));
        const candidateNames = [...new Set([...matches, ...componentCandidates])];
        const scored = candidateNames
            .map((name) => ({ name, ...scoreClass(name, terms.terms, []) }))
            .filter((candidate) => candidate.score > 0)
            .sort((left, right) => right.score - left.score)
            .slice(0, options.maxClasses);
        const inspected = [];
        for (const candidate of scored) {
            if (options.signal?.aborted === true) {
                throw new ReaderError("REA_ANALYSIS_FAILED", "Feature investigation was cancelled.");
            }
            try {
                const inspection = await this.#fetchClass(draft, candidate.name, {
                    signal: options.signal,
                    methodLimit: 100,
                    includeFields: false,
                });
                draft.addClass(inspection);
                inspected.push(inspection);
                options.onProgress?.({
                    progress: inspected.length,
                    total: scored.length,
                    message: `Inspected ${candidate.name}`,
                });
            }
            catch (error) {
                if (isFatal(error, options.signal))
                    throw error;
                draft.addDiagnostic(diagnosticFromError(isReaderError(error)
                    ? error
                    : new ReaderError("REA_ANALYSIS_PARTIAL", errorMessage(error)), "inspect_android_class"));
            }
        }
        const methodTargets = inspected
            .flatMap((inspection) => inspection.methods
            .filter((method) => !method.is_constructor && method.name !== "<init>")
            .map((method) => ({
            class_name: inspection.class_name,
            method,
            score: scoreMethod(method.name, terms.terms),
        })))
            .filter((item) => item.score > 0)
            .sort((left, right) => right.score - left.score)
            .slice(0, options.maxMethods);
        const methods = [];
        for (const target of methodTargets) {
            if (options.signal?.aborted === true) {
                throw new ReaderError("REA_ANALYSIS_FAILED", "Feature investigation was cancelled.");
            }
            try {
                const inspection = await this.#fetchMethod(draft, target.class_name, target.method.name, {
                    signal: options.signal,
                    overloadIndex: target.method.overload_index,
                });
                draft.addMethod(inspection);
                methods.push(inspection);
            }
            catch (error) {
                if (isFatal(error, options.signal))
                    throw error;
                draft.addDiagnostic(diagnosticFromError(isReaderError(error)
                    ? error
                    : new ReaderError("REA_ANALYSIS_PARTIAL", errorMessage(error)), "inspect_android_method"));
            }
        }
        let traced = null;
        const topMethod = methodTargets[0];
        if (topMethod !== undefined) {
            try {
                traced = await this.#fetchTrace(draft, topMethod.class_name, {
                    signal: options.signal,
                    methodName: topMethod.method.name,
                    overloadIndex: topMethod.method.overload_index,
                    referenceLimit: 100,
                });
                draft.addTrace(traced);
            }
            catch (error) {
                if (isFatal(error, options.signal))
                    throw error;
                draft.addDiagnostic(diagnosticFromError(isReaderError(error)
                    ? error
                    : new ReaderError("REA_ANALYSIS_PARTIAL", errorMessage(error)), "trace_android_references"));
            }
        }
        const candidates = inspected
            .map((inspection) => {
            const scoredClass = scoreClass(inspection.class_name, terms.terms, inspection.methods.map((method) => method.name));
            return {
                class_name: inspection.class_name,
                score: scoredClass.score,
                matched_terms: scoredClass.matched_terms,
                method_names: inspection.methods.slice(0, 10).map((method) => method.name),
                evidence_id: inspection.evidence_id,
                inspected: true,
            };
        })
            .sort((left, right) => right.score - left.score);
        const status = candidates.some((candidate) => candidate.matched_terms.length > 0) ||
            methods.some((method) => scoreMethod(method.method_name, terms.terms) > 0)
            ? "supported"
            : candidates.length > 0
                ? "weak"
                : "unknown";
        const observations = [
            `Query terms: ${terms.terms.map((term) => `${term.term}(${term.weight})`).join(", ") || "(none extracted)"}.`,
            `Static class-name search produced ${matches.size} distinct candidate name(s) from ${searchTerms.length} query term(s).`,
            `Inspected ${inspected.length} class(es) and ${methods.length} method(s) within the bounded feature budget.`,
        ];
        if (traced !== null) {
            observations.push(`Top method ${traced.class_name}${traced.method_name === null ? "" : `.${traced.method_name}`} has ${traced.total} static using node(s).`);
        }
        if (status === "unknown") {
            observations.push("No candidate class matched the extracted terms. This does not prove the feature is absent; it may be obfuscated, dynamically dispatched or named differently.");
        }
        const featureEvidence = uniqueStrings([
            ...matchEvidence,
            ...inspected.map((inspection) => inspection.evidence_id),
            ...methods.map((method) => method.evidence_id),
            ...(traced === null ? [] : [traced.evidence_id]),
        ]).slice(0, 50);
        return {
            feature_id: stableId("apfeat", { question: terms.normalized_question }),
            query: terms.normalized_question,
            summary: status === "supported"
                ? `Static candidates support the existence of code related to "${terms.normalized_question}": ${candidates.slice(0, 5).map((candidate) => candidate.class_name).join(", ")}. Runtime use is not established.`
                : status === "weak"
                    ? `Only weak static candidates were found for "${terms.normalized_question}"; no inspected method clearly matches the query.`
                    : `No static class or method candidate was found for "${terms.normalized_question}" within the bounded search.`,
            status,
            candidates,
            observations,
            method_evidence: methods.map((method) => method.evidence_id),
            evidence_refs: featureEvidence,
            limitations: [
                "Feature discovery uses static name/method heuristics over top-level classes; it is not semantic decompilation.",
                "Obfuscation, reflection, dynamic registration, generated code and native implementations can hide feature code.",
                "Candidate presence does not establish reachability, runtime execution or user-visible behavior.",
            ],
            next_investigations: [
                "Inspect the highest-scoring candidate classes and methods, then trace their static references.",
                "Check manifest components and resource strings for feature entry points not visible in class names.",
            ],
        };
    }
    async #fetchClass(draft, className, options) {
        const parsed = await this.#evidence(draft, "inspect_android_class", { path: draft.apk.resolved_path, class_name: className, detail: "summary" }, { signal: options.signal }, false);
        const base = classInspection(parsed, className);
        if (base === null) {
            throw new ReaderError("REA_TOOL_SCHEMA_CHANGED", `inspect_android_class returned no class facts for ${className}.`, { details: { evidence_id: parsed.evidenceId } });
        }
        let methods = base.methods;
        let fields = base.fields;
        const catalog = await this.#client.ensureConnected();
        if (this.#hasTool(catalog, "inspect_analysis_view")) {
            try {
                const view = await this.#evidence(draft, "inspect_analysis_view", {
                    source: { kind: "retained-evidence", evidence_id: parsed.retainedEvidenceId },
                    view: {
                        kind: "android-class",
                        facet: "methods",
                        offset: 0,
                        limit: Math.max(1, Math.min(options.methodLimit, 500)),
                    },
                }, { signal: options.signal }, false);
                const parsedView = classInspection(view, className);
                if (parsedView !== null && parsedView.methods.length > 0)
                    methods = parsedView.methods;
            }
            catch (error) {
                if (isFatal(error, options.signal))
                    throw error;
                draft.addDiagnostic(diagnosticFromError(isReaderError(error)
                    ? error
                    : new ReaderError("REA_ANALYSIS_PARTIAL", errorMessage(error)), "inspect_analysis_view"));
            }
            if (options.includeFields) {
                try {
                    const view = await this.#evidence(draft, "inspect_analysis_view", {
                        source: { kind: "retained-evidence", evidence_id: parsed.retainedEvidenceId },
                        view: {
                            kind: "android-class",
                            facet: "fields",
                            offset: 0,
                            limit: 200,
                            static_values: true,
                        },
                    }, { signal: options.signal }, false);
                    const parsedView = classInspection(view, className);
                    if (parsedView !== null && parsedView.fields.length > 0)
                        fields = parsedView.fields;
                }
                catch (error) {
                    if (isFatal(error, options.signal))
                        throw error;
                    draft.addDiagnostic(diagnosticFromError(isReaderError(error)
                        ? error
                        : new ReaderError("REA_ANALYSIS_PARTIAL", errorMessage(error)), "inspect_analysis_view"));
                }
            }
        }
        return {
            ...base,
            methods,
            fields,
            method_count: base.method_count ?? (methods.length > 0 ? methods.length : null),
            limitations: uniqueStrings([
                ...base.limitations,
                "Method and field pages are bounded; the returned member list may omit entries beyond the requested page.",
            ]),
        };
    }
    async #fetchMethod(draft, className, methodName, options) {
        const args = {
            path: draft.apk.resolved_path,
            class_name: className,
            method_name: methodName,
            detail: "summary",
        };
        if (options.overloadIndex !== null)
            args.overload_index = options.overloadIndex;
        const parsed = await this.#evidence(draft, "inspect_android_method", args, { signal: options.signal }, false);
        const inspection = methodInspection(parsed);
        if (inspection === null) {
            throw new ReaderError("REA_TOOL_SCHEMA_CHANGED", `inspect_android_method returned no method facts for ${className}.${methodName}.`, { details: { evidence_id: parsed.evidenceId } });
        }
        return inspection;
    }
    async #fetchTrace(draft, className, options) {
        const args = {
            path: draft.apk.resolved_path,
            class_name: className,
            detail: "summary",
        };
        if (options.methodName !== null)
            args.method_name = options.methodName;
        if (options.overloadIndex !== null)
            args.overload_index = options.overloadIndex;
        const parsed = await this.#evidence(draft, "trace_android_references", args, { signal: options.signal }, false);
        const base = referenceTrace(parsed, className, options.methodName);
        if (base === null) {
            throw new ReaderError("REA_TOOL_SCHEMA_CHANGED", `trace_android_references returned no trace facts for ${className}.`, { details: { evidence_id: parsed.evidenceId } });
        }
        if (base.references.length > 0 || base.total === 0)
            return base;
        const catalog = await this.#client.ensureConnected();
        if (!this.#hasTool(catalog, "inspect_analysis_view"))
            return base;
        try {
            const view = await this.#evidence(draft, "inspect_analysis_view", {
                source: { kind: "retained-evidence", evidence_id: parsed.retainedEvidenceId },
                view: {
                    kind: "android-references",
                    facet: "references",
                    offset: 0,
                    limit: Math.max(1, Math.min(options.referenceLimit, 500)),
                    fields: [...REFERENCE_FIELDS],
                },
            }, { signal: options.signal }, false);
            const parsedView = referenceTrace(view, className, options.methodName);
            if (parsedView !== null && parsedView.references.length > 0) {
                return {
                    ...base,
                    references: parsedView.references,
                    limitations: uniqueStrings([
                        ...base.limitations,
                        "Reference rows are a bounded page; the total counts containing using nodes, not individual invokes.",
                    ]),
                };
            }
        }
        catch (error) {
            if (isFatal(error, options.signal))
                throw error;
            draft.addDiagnostic(diagnosticFromError(isReaderError(error)
                ? error
                : new ReaderError("REA_ANALYSIS_PARTIAL", errorMessage(error)), "inspect_analysis_view"));
        }
        return base;
    }
    async #searchClasses(draft, query, offset, limit, signal) {
        const parsed = await this.#evidence(draft, "search_android_classes", { path: draft.apk.resolved_path, query, offset, limit }, { signal }, false);
        const facts = classSearchFacts(parsed);
        if (facts === null) {
            throw new ReaderError("REA_TOOL_SCHEMA_CHANGED", "search_android_classes returned no search facts.", { details: { evidence_id: parsed.evidenceId } });
        }
        return {
            matches: facts.matches,
            total_classes: facts.total_classes,
            next_offset: facts.next_offset,
            duplicate_names: facts.duplicate_names,
            evidence_id: parsed.evidenceId,
        };
    }
    async #buildWorkflow(draft, targetClass, options) {
        const catalog = await this.#client.ensureConnected();
        if (!this.#hasTool(catalog, "trace_android_references")) {
            throw new ReaderError("REA_REQUIRED_TOOL_MISSING", "REA does not expose trace_android_references.");
        }
        const nodes = new Map();
        const edges = new Map();
        const evidence = [];
        const diagnostics = [];
        const addNode = (type, name, label, refs) => {
            const id = stableId("apn", { type, name });
            const existing = nodes.get(id);
            if (existing === undefined) {
                nodes.set(id, {
                    node_id: id,
                    type,
                    name,
                    label,
                    attributes: { source: "reverse-static-reference-trace" },
                    evidence_refs: refs,
                });
            }
            else if (refs.length > 0) {
                nodes.set(id, {
                    ...existing,
                    evidence_refs: uniqueStrings([...existing.evidence_refs, ...refs]),
                });
            }
            return id;
        };
        const addEdge = (from, to, refs, limitations) => {
            const id = stableId("ape", { kind: "references", from, to });
            if (!edges.has(id)) {
                edges.set(id, {
                    edge_id: id,
                    kind: "references",
                    from,
                    to,
                    status: "fact",
                    confidence: "high",
                    evidence_refs: refs,
                    limitations,
                });
            }
        };
        const rootClassId = addNode("class", targetClass, targetClass, []);
        let rootId = rootClassId;
        let rootMethodName = null;
        if (options.targetMethod !== null) {
            rootMethodName = options.targetMethod;
            rootId = addNode("method", `${targetClass}#${options.targetMethod}:${options.overloadIndex ?? 0}`, `${targetClass}.${options.targetMethod}`, []);
            addEdge(rootClassId, rootId, [], [
                "The selected method belongs to this class by static declaration.",
            ]);
        }
        let frontier = [
            {
                className: targetClass,
                methodName: options.targetMethod,
                overloadIndex: options.overloadIndex,
                nodeId: rootId,
                depth: 0,
            },
        ];
        const visited = new Set([`${targetClass}#${options.targetMethod ?? "*"}`]);
        let calls = 0;
        let tracedTargets = 0;
        let errors = 0;
        let truncated = false;
        let anyCalls = false;
        while (frontier.length > 0) {
            if (options.signal?.aborted === true) {
                throw new ReaderError("REA_ANALYSIS_FAILED", "Workflow tracing was cancelled.");
            }
            const next = [];
            for (const item of frontier) {
                if (calls >= options.maxNodes || calls >= 40) {
                    truncated = true;
                    break;
                }
                calls += 1;
                let trace;
                try {
                    trace = await this.#fetchTrace(draft, item.className, {
                        signal: options.signal,
                        methodName: item.methodName,
                        overloadIndex: item.overloadIndex,
                        referenceLimit: 200,
                    });
                    draft.addTrace(trace);
                    tracedTargets += 1;
                    anyCalls = true;
                }
                catch (error) {
                    if (isFatal(error, options.signal))
                        throw error;
                    errors += 1;
                    diagnostics.push(`${item.className}${item.methodName === null ? "" : `.${item.methodName}`}: ${errorMessage(error)}`);
                    continue;
                }
                evidence.push(trace.evidence_id);
                const targetNode = nodes.get(item.nodeId);
                if (targetNode !== undefined) {
                    nodes.set(item.nodeId, {
                        ...targetNode,
                        evidence_refs: uniqueStrings([...targetNode.evidence_refs, trace.evidence_id]),
                    });
                }
                for (const reference of trace.references) {
                    const callerClass = reference.containing_class;
                    if (callerClass === "?" || callerClass.length === 0)
                        continue;
                    const callerId = addNode("class", callerClass, callerClass, [trace.evidence_id]);
                    addEdge(callerId, item.nodeId, [trace.evidence_id], [
                        ...trace.limitations.slice(0, 3),
                        "Reverse static reference edge; runtime call order and dynamic dispatch are not inferred.",
                    ]);
                    if (item.depth + 1 <= options.maxDepth) {
                        const key = `${callerClass}#*`;
                        if (!visited.has(key)) {
                            visited.add(key);
                            if (nodes.size + next.length < options.maxNodes) {
                                next.push({
                                    className: callerClass,
                                    methodName: null,
                                    overloadIndex: null,
                                    nodeId: callerId,
                                    depth: item.depth + 1,
                                });
                            }
                            else {
                                truncated = true;
                            }
                        }
                    }
                    else {
                        truncated = true;
                    }
                }
                options.onProgress?.({
                    progress: Math.min(calls, options.maxNodes),
                    total: options.maxNodes,
                    message: `Traced ${item.className}${item.methodName === null ? "" : `.${item.methodName}`}`,
                });
            }
            frontier = next;
        }
        const status = errors > 0 && tracedTargets === 0
            ? "unknown-target"
            : errors > 0
                ? "partial"
                : edges.size === 0
                    ? "no-static-callers"
                    : "traced";
        return {
            workflow_id: stableId("apw", {
                targetClass,
                targetMethod: rootMethodName,
                maxDepth: options.maxDepth,
                nodes: [...nodes.keys()],
            }),
            entry: options.targetMethod === null ? targetClass : `${targetClass}.${options.targetMethod}`,
            target_class: targetClass,
            target_method: rootMethodName,
            status,
            max_depth: options.maxDepth,
            max_nodes: options.maxNodes,
            truncated: truncated || diagnostics.length > 0,
            nodes: [...nodes.values()],
            edges: [...edges.values()],
            evidence_refs: uniqueStrings(evidence),
            limitations: uniqueStrings([
                "Reverse static reference tracing is bounded by depth and node budget; truncation does not mean there are no further callers.",
                "Static using nodes do not prove runtime invocation, reflection, JNI linkage or dynamic registration.",
                ...diagnostics.slice(0, 5),
                ...(anyCalls ? [] : ["No trace call completed."]),
            ]),
        };
    }
    #rebuild(draft) {
        const bundle = buildFindings({
            packageFacts: draft.package,
            components: draft.components,
            signature: draft.signature,
            resources: draft.resources,
            native: draft.native,
            flutter: draft.flutter,
            projectionNativeLibraries: draft.projection?.nativeLibraries ?? [],
            projectionEvidenceId: draft.projection?.evidenceId ?? null,
            resourceFiles: draft.projection?.resourceEntries ?? [],
            dexFiles: draft.projection?.dexEntries ?? [],
            runtimeFamilies: draft.projection?.runtimeFamilies ?? [],
            inspectedClassCount: draft.classes.length,
            inspectedMethodCount: draft.methods.length,
            featureStatuses: draft.features.map((feature) => feature.status),
        });
        const featureFindings = draft.features.map((feature) => ({
            finding_id: stableId("apf", { title: "feature", id: feature.feature_id }),
            category: "feature",
            title: `Feature question: ${feature.query}`,
            statement: feature.summary,
            kind: feature.status === "supported" ? "hypothesis" : "unknown",
            confidence: feature.status === "supported" ? "medium" : "low",
            review_priority: "medium",
            evidence_refs: feature.evidence_refs.slice(0, 20),
            limitations: feature.limitations,
        }));
        draft.findings = sortFindings([...bundle.findings, ...featureFindings]);
        draft.observations = [...bundle.observations];
        const graph = buildGraph({
            packageFacts: draft.package,
            components: draft.components,
            classes: draft.classes,
            methods: draft.methods,
            traces: draft.traces,
            signature: draft.signature,
            projection: draft.projection,
            features: draft.features,
            maxNodes: this.#config.maxGraphNodes,
            maxEdges: this.#config.maxGraphEdges,
        });
        draft.graph = graph;
        const coverageNotes = [];
        coverageNotes.push(`Component coverage: ${draft.components_coverage.note}`);
        if (draft.resources === null) {
            coverageNotes.push("Resources were not decoded; localized strings and resource reachability are outside this analysis.");
        }
        if (draft.signature === null) {
            coverageNotes.push("APK signing metadata was not inspected; signer identity and authenticity remain unknown.");
        }
        else {
            coverageNotes.push("Signing structure was inspected but no signature or certificate chain was cryptographically verified.");
        }
        if (draft.graph.truncated_nodes > 0 || draft.graph.truncated_edges > 0) {
            coverageNotes.push(`Reader graph limits dropped ${draft.graph.truncated_nodes} node(s) and ${draft.graph.truncated_edges} edge(s); page budgets are explicit, not proof of absence.`);
        }
        if (draft.evidence_truncated > 0) {
            coverageNotes.push(`${draft.evidence_truncated} Evidence reference(s) exceeded the reader's evidence index limit and are counted but not stored.`);
        }
        if (draft.upstream_target_sha256 !== null && draft.target_digest_matches === false) {
            coverageNotes.push("The upstream Evidence subject digest does not match the locally admitted APK digest; no conclusions should be drawn from this record.");
        }
        draft.limitations = [...uniqueStrings([...bundle.limitations, ...coverageNotes])];
        draft.unknowns = [...bundle.unknowns];
        draft.next_investigations = [...bundle.next_investigations];
        if (draft.status === "running") {
            draft.status = draft.diagnostics.length === 0 ? "complete" : "partial";
        }
    }
    async #draftFor(record, options) {
        const catalog = await this.#client.ensureConnected();
        const compatibility = buildCompatibilityReport(catalog);
        assertCompatible(compatibility);
        if (options.signal?.aborted === true) {
            throw new ReaderError("REA_ANALYSIS_FAILED", "Operation was cancelled.");
        }
        const draft = new AnalysisDraft({
            identity: record.apk,
            catalog,
            profile: record.profile,
            question: record.question,
            config: this.#config,
            record,
        });
        // Preserve the persisted status (e.g. "complete") when enriching an
        // existing analysis; AnalysisDraft defaults to "running" for new drafts.
        return draft;
    }
    async #save(draft) {
        await this.#store.save(draft.toRecord());
    }
    async #evidence(draft, tool, args, options, required) {
        const catalog = await this.#client.ensureConnected();
        if (!this.#hasTool(catalog, tool)) {
            throw new ReaderError("REA_REQUIRED_TOOL_MISSING", `REA does not expose ${tool}.`, {
                details: { tool },
                remediation: "Use a REA release that exposes the Android analysis family.",
            });
        }
        const callOptions = {
            signal: options.signal,
            onProgress: (update) => {
                if (options.onProgress === undefined)
                    return;
                const completed = draft.plan.filter((step) => step.status !== "pending" && step.status !== "running").length;
                options.onProgress({
                    progress: completed,
                    total: draft.plan.length,
                    message: `${tool}: ${update.message ?? `progress ${update.progress}`}`,
                });
            },
        };
        const outcome = await this.#client.callTool(tool, args, callOptions);
        if (!outcome.ok)
            throw outcomeError(outcome, required);
        const parsed = parseEvidence(outcome);
        draft.addEvidence(parsed, catalog, tool);
        if (draft.target_digest_matches === false) {
            throw new ReaderError("APK_INPUT_REJECTED", `Upstream Evidence subject digest ${parsed.targetSha256 ?? "unknown"} does not match the locally admitted APK digest ${draft.apk.sha256}.`, {
                details: {
                    tool,
                    evidence_id: parsed.evidenceId,
                    local_sha256: draft.apk.sha256,
                    upstream_sha256: parsed.targetSha256,
                },
                remediation: "Re-run analysis after ensuring the APK is stable and not concurrently modified.",
            });
        }
        return parsed;
    }
    async #optionalEvidence(draft, tool, args, options) {
        try {
            return await this.#evidence(draft, tool, args, options, false);
        }
        catch (error) {
            if (isFatal(error, options.signal))
                throw error;
            draft.addDiagnostic(diagnosticFromError(isReaderError(error)
                ? error
                : new ReaderError("REA_ANALYSIS_PARTIAL", errorMessage(error), {
                    cause: error,
                    retryable: false,
                }), tool));
            return null;
        }
    }
    #hasTool(catalog, name) {
        return catalog.tools.some((tool) => tool.name === name);
    }
    async #withAnalysisQueue(operation) {
        const previous = this.#analysisQueue;
        let release;
        this.#analysisQueue = new Promise((resolve) => {
            release = resolve;
        });
        await previous;
        try {
            return await operation();
        }
        finally {
            release();
        }
    }
    async #withAnalysisLock(analysisId, operation) {
        const previous = this.#locks.get(analysisId) ?? Promise.resolve();
        const run = previous.then(() => operation(), () => operation());
        const tail = run.then(() => undefined, () => undefined);
        this.#locks.set(analysisId, tail);
        try {
            return await run;
        }
        finally {
            if (this.#locks.get(analysisId) === tail)
                this.#locks.delete(analysisId);
        }
    }
}
//# sourceMappingURL=orchestrator.js.map