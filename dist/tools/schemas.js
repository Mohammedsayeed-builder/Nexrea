import { z } from "zod";
export const analysisIdSchema = z
    .string()
    .regex(/^reaforge_[0-9a-f]{32}$/u, "analysis_id must be a REAforge analysis id (reaforge_<32 hex>)")
    .describe("Reader analysis id returned by reaforge_analyze.");
const offset = z
    .number()
    .int()
    .min(0)
    .optional()
    .default(0)
    .describe("Zero-based row offset for pagination.");
const pageLimit = (maximum) => z
    .number()
    .int()
    .min(1)
    .max(maximum)
    .optional()
    .describe(`Maximum rows to return (1-${maximum}).`);
const staticNote = "Static evidence only. The reader never executes the APK and never contacts a device, ADB, Frida or JEB.";
export const capabilitiesInput = z.strictObject({});
export const listAnalysesInput = z.strictObject({
    limit: pageLimit(200).describe("Maximum analyses to list (1-200, newest first)."),
});
export const analyzeInput = z.strictObject({
    path: z
        .string()
        .min(1)
        .describe("Absolute path to an APK the caller owns or is authorized to analyze. Relative paths, non-.apk files and non-ZIP files are rejected."),
    profile: z
        .enum(["quick", "deep"])
        .optional()
        .default("quick")
        .describe("quick inspects package/components/signature/inventory/flutter and a small feature budget; deep requests resources, JNI and wider class/method budgets."),
    question: z
        .string()
        .min(3)
        .max(2_000)
        .optional()
        .describe("Optional feature question, for example 'How does login work?'. Answers are static candidate assessments, never runtime claims."),
    include_resources: z
        .boolean()
        .optional()
        .describe("Decode Apktool resource tables and localized strings. Defaults to true for deep, false for quick."),
    include_signature: z
        .boolean()
        .optional()
        .describe("Inspect static signing-block structure (never verifies signatures). Defaults to true."),
    include_native: z
        .boolean()
        .optional()
        .describe("Inspect JNI declarations and native-library bindings. Defaults to true for deep, false for quick."),
    include_flutter: z.boolean().optional().describe("Identify Flutter AOT build indicators. Defaults to true."),
    include_graph: z
        .boolean()
        .optional()
        .describe("Project REA's Android application graph from artifact inventory Evidence. Defaults to true."),
    max_components: z
        .number()
        .int()
        .min(1)
        .max(5_000)
        .optional()
        .describe("Maximum component declarations to page (1-5000). Defaults to 250 quick / 1000 deep."),
    max_inspected_classes: z
        .number()
        .int()
        .min(0)
        .max(25)
        .optional()
        .describe("Maximum feature candidate classes to inspect (0-25). Defaults to 5 quick / 15 deep."),
    max_inspected_methods: z
        .number()
        .int()
        .min(0)
        .max(50)
        .optional()
        .describe("Maximum feature candidate methods to decompile (0-50). Defaults to 6 quick / 20 deep."),
});
export const summaryInput = z.strictObject({
    analysis_id: analysisIdSchema,
});
export const componentsInput = z.strictObject({
    analysis_id: analysisIdSchema,
    offset,
    limit: pageLimit(200).default(25),
    search: z.string().max(500).optional().describe("Case-insensitive substring over component names and authorities."),
    kind: z
        .enum(["activity", "activity-alias", "service", "receiver", "provider"])
        .optional()
        .describe("Filter by projected component kind."),
    exported: z.boolean().optional().describe("Filter by static exported-or-SDK-default status."),
    missing_permission: z
        .boolean()
        .optional()
        .describe("When true, return only exported declarations with no component-level permission."),
});
export const findingsInput = z.strictObject({
    analysis_id: analysisIdSchema,
    offset,
    limit: pageLimit(100).default(10),
    category: z
        .enum([
        "attack-surface",
        "permission",
        "component",
        "signing",
        "native",
        "architecture",
        "feature",
        "data-flow",
        "unknown",
    ])
        .optional(),
    priority: z.enum(["low", "medium", "high"]).optional(),
    kind: z.enum(["fact", "derivation", "hypothesis", "unknown"]).optional(),
    include_observations: z
        .boolean()
        .optional()
        .default(false)
        .describe("Include up to 50 observations rather than the default 10."),
});
export const featuresInput = z.strictObject({
    analysis_id: analysisIdSchema,
    offset,
    limit: pageLimit(50).default(10),
    status: z.enum(["supported", "weak", "unknown"]).optional(),
});
export const evidenceInput = z.strictObject({
    analysis_id: analysisIdSchema,
    offset,
    limit: pageLimit(100).default(10),
    tool: z.string().min(1).max(200).optional().describe("Filter by upstream producing tool name."),
    evidence_id: z.string().min(1).max(200).optional().describe("Return one exact Evidence reference."),
});
export const graphInput = z.strictObject({
    analysis_id: analysisIdSchema,
    offset,
    limit: pageLimit(200).default(25),
    edge_offset: z
        .number()
        .int()
        .min(0)
        .optional()
        .default(0)
        .describe("Zero-based edge offset for pagination."),
    edge_limit: pageLimit(500).default(50),
    node_type: z
        .enum([
        "app",
        "component",
        "class",
        "method",
        "permission",
        "intent-action",
        "native-library",
        "dex",
        "signer",
        "feature",
        "endpoint",
    ])
        .optional(),
    edge_kind: z
        .enum([
        "declares",
        "implements",
        "handles-intent",
        "requests-permission",
        "requires-permission",
        "declares-method",
        "references",
        "loads-library",
        "contains-dex",
        "signed-by",
        "relates-to-feature",
        "exposes-endpoint",
    ])
        .optional(),
    node_id: z
        .string()
        .min(1)
        .max(200)
        .optional()
        .describe("Return this node and edges incident to it."),
});
export const classesInput = z.strictObject({
    analysis_id: analysisIdSchema,
    offset,
    limit: pageLimit(100).default(25),
    search: z.string().max(500).optional().describe("Case-insensitive substring over inspected class names."),
});
export const inspectClassInput = z.strictObject({
    analysis_id: analysisIdSchema,
    class_name: z
        .string()
        .min(1)
        .max(1_000)
        .describe("Exact top-level class name as reported by REA. Use reaforge_search to find names."),
    method_limit: z
        .number()
        .int()
        .min(1)
        .max(500)
        .optional()
        .default(200)
        .describe("Maximum method rows to return (1-500)."),
    include_fields: z
        .boolean()
        .optional()
        .default(false)
        .describe("Also page up to 200 fields and encoded static values."),
});
export const inspectMethodInput = z.strictObject({
    analysis_id: analysisIdSchema,
    class_name: z.string().min(1).max(1_000),
    method_name: z.string().min(1).max(1_000),
    overload_index: z
        .number()
        .int()
        .min(0)
        .max(10_000)
        .optional()
        .describe("Exact overload index from reaforge_inspect_class. Ambiguous names should be disambiguated explicitly."),
});
export const traceReferencesInput = z.strictObject({
    analysis_id: analysisIdSchema,
    class_name: z.string().min(1).max(1_000),
    method_name: z.string().min(1).max(1_000).optional(),
    overload_index: z.number().int().min(0).max(10_000).optional(),
    reference_limit: z
        .number()
        .int()
        .min(1)
        .max(500)
        .optional()
        .default(200)
        .describe("Maximum reference rows to page from retained Evidence (1-500)."),
});
export const traceWorkflowInput = z.strictObject({
    analysis_id: analysisIdSchema,
    target_class: z.string().min(1).max(1_000),
    target_method: z.string().min(1).max(1_000).optional(),
    overload_index: z.number().int().min(0).max(10_000).optional(),
    max_depth: z
        .number()
        .int()
        .min(1)
        .max(4)
        .optional()
        .default(2)
        .describe("Reverse reference depth (1-4). Higher depth multiplies REA trace calls."),
    max_nodes: z
        .number()
        .int()
        .min(1)
        .max(100)
        .optional()
        .default(24)
        .describe("Maximum trace calls / graph nodes (1-100). Truncation is reported explicitly."),
});
export const featureInput = z.strictObject({
    analysis_id: analysisIdSchema,
    question: z.string().min(3).max(2_000),
    max_inspected_classes: z.number().int().min(1).max(25).optional().default(6),
    max_inspected_methods: z.number().int().min(0).max(50).optional().default(8),
});
export const searchInput = z.strictObject({
    analysis_id: analysisIdSchema,
    query: z
        .string()
        .min(1)
        .max(500)
        .describe("Case-sensitive top-level class-name substring. Empty queries are not accepted by this reader."),
    offset,
    limit: pageLimit(200).default(25),
});
export const reportInput = z.strictObject({
    analysis_id: analysisIdSchema,
    format: z
        .enum(["summary", "json", "markdown"])
        .optional()
        .default("summary")
        .describe("summary returns the dossier overview; json/markdown persist a complete report under REAFORGE_REPORTS_DIR and return its path, size and SHA-256."),
    write: z
        .boolean()
        .optional()
        .default(true)
        .describe("For json/markdown, write the report file. When false, no file is written and report_path is null; the dossier is still returned."),
});
export const helpText = staticNote;
//# sourceMappingURL=schemas.js.map