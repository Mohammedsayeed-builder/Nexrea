import { z } from "zod";
export declare const analysisIdSchema: z.ZodString;
export declare const capabilitiesInput: z.ZodObject<{}, z.core.$strict>;
export declare const listAnalysesInput: z.ZodObject<{
    limit: z.ZodOptional<z.ZodNumber>;
}, z.core.$strict>;
export declare const analyzeInput: z.ZodObject<{
    path: z.ZodString;
    profile: z.ZodDefault<z.ZodOptional<z.ZodEnum<{
        quick: "quick";
        deep: "deep";
    }>>>;
    question: z.ZodOptional<z.ZodString>;
    include_resources: z.ZodOptional<z.ZodBoolean>;
    include_signature: z.ZodOptional<z.ZodBoolean>;
    include_native: z.ZodOptional<z.ZodBoolean>;
    include_flutter: z.ZodOptional<z.ZodBoolean>;
    include_graph: z.ZodOptional<z.ZodBoolean>;
    max_components: z.ZodOptional<z.ZodNumber>;
    max_inspected_classes: z.ZodOptional<z.ZodNumber>;
    max_inspected_methods: z.ZodOptional<z.ZodNumber>;
}, z.core.$strict>;
export declare const summaryInput: z.ZodObject<{
    analysis_id: z.ZodString;
}, z.core.$strict>;
export declare const componentsInput: z.ZodObject<{
    analysis_id: z.ZodString;
    offset: z.ZodDefault<z.ZodOptional<z.ZodNumber>>;
    limit: z.ZodDefault<z.ZodOptional<z.ZodNumber>>;
    search: z.ZodOptional<z.ZodString>;
    kind: z.ZodOptional<z.ZodEnum<{
        provider: "provider";
        service: "service";
        receiver: "receiver";
        activity: "activity";
        "activity-alias": "activity-alias";
    }>>;
    exported: z.ZodOptional<z.ZodBoolean>;
    missing_permission: z.ZodOptional<z.ZodBoolean>;
}, z.core.$strict>;
export declare const findingsInput: z.ZodObject<{
    analysis_id: z.ZodString;
    offset: z.ZodDefault<z.ZodOptional<z.ZodNumber>>;
    limit: z.ZodDefault<z.ZodOptional<z.ZodNumber>>;
    category: z.ZodOptional<z.ZodEnum<{
        unknown: "unknown";
        "attack-surface": "attack-surface";
        permission: "permission";
        component: "component";
        signing: "signing";
        native: "native";
        architecture: "architecture";
        feature: "feature";
        "data-flow": "data-flow";
    }>>;
    priority: z.ZodOptional<z.ZodEnum<{
        low: "low";
        medium: "medium";
        high: "high";
    }>>;
    kind: z.ZodOptional<z.ZodEnum<{
        fact: "fact";
        derivation: "derivation";
        hypothesis: "hypothesis";
        unknown: "unknown";
    }>>;
    include_observations: z.ZodDefault<z.ZodOptional<z.ZodBoolean>>;
}, z.core.$strict>;
export declare const featuresInput: z.ZodObject<{
    analysis_id: z.ZodString;
    offset: z.ZodDefault<z.ZodOptional<z.ZodNumber>>;
    limit: z.ZodDefault<z.ZodOptional<z.ZodNumber>>;
    status: z.ZodOptional<z.ZodEnum<{
        unknown: "unknown";
        supported: "supported";
        weak: "weak";
    }>>;
}, z.core.$strict>;
export declare const evidenceInput: z.ZodObject<{
    analysis_id: z.ZodString;
    offset: z.ZodDefault<z.ZodOptional<z.ZodNumber>>;
    limit: z.ZodDefault<z.ZodOptional<z.ZodNumber>>;
    tool: z.ZodOptional<z.ZodString>;
    evidence_id: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
export declare const graphInput: z.ZodObject<{
    analysis_id: z.ZodString;
    offset: z.ZodDefault<z.ZodOptional<z.ZodNumber>>;
    limit: z.ZodDefault<z.ZodOptional<z.ZodNumber>>;
    edge_offset: z.ZodDefault<z.ZodOptional<z.ZodNumber>>;
    edge_limit: z.ZodDefault<z.ZodOptional<z.ZodNumber>>;
    node_type: z.ZodOptional<z.ZodEnum<{
        permission: "permission";
        component: "component";
        feature: "feature";
        app: "app";
        class: "class";
        method: "method";
        "intent-action": "intent-action";
        "native-library": "native-library";
        dex: "dex";
        signer: "signer";
        endpoint: "endpoint";
    }>>;
    edge_kind: z.ZodOptional<z.ZodEnum<{
        declares: "declares";
        implements: "implements";
        "handles-intent": "handles-intent";
        "requests-permission": "requests-permission";
        "requires-permission": "requires-permission";
        "declares-method": "declares-method";
        references: "references";
        "loads-library": "loads-library";
        "contains-dex": "contains-dex";
        "signed-by": "signed-by";
        "relates-to-feature": "relates-to-feature";
        "exposes-endpoint": "exposes-endpoint";
    }>>;
    node_id: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
export declare const classesInput: z.ZodObject<{
    analysis_id: z.ZodString;
    offset: z.ZodDefault<z.ZodOptional<z.ZodNumber>>;
    limit: z.ZodDefault<z.ZodOptional<z.ZodNumber>>;
    search: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
export declare const inspectClassInput: z.ZodObject<{
    analysis_id: z.ZodString;
    class_name: z.ZodString;
    method_limit: z.ZodDefault<z.ZodOptional<z.ZodNumber>>;
    include_fields: z.ZodDefault<z.ZodOptional<z.ZodBoolean>>;
}, z.core.$strict>;
export declare const inspectMethodInput: z.ZodObject<{
    analysis_id: z.ZodString;
    class_name: z.ZodString;
    method_name: z.ZodString;
    overload_index: z.ZodOptional<z.ZodNumber>;
}, z.core.$strict>;
export declare const traceReferencesInput: z.ZodObject<{
    analysis_id: z.ZodString;
    class_name: z.ZodString;
    method_name: z.ZodOptional<z.ZodString>;
    overload_index: z.ZodOptional<z.ZodNumber>;
    reference_limit: z.ZodDefault<z.ZodOptional<z.ZodNumber>>;
}, z.core.$strict>;
export declare const traceWorkflowInput: z.ZodObject<{
    analysis_id: z.ZodString;
    target_class: z.ZodString;
    target_method: z.ZodOptional<z.ZodString>;
    overload_index: z.ZodOptional<z.ZodNumber>;
    max_depth: z.ZodDefault<z.ZodOptional<z.ZodNumber>>;
    max_nodes: z.ZodDefault<z.ZodOptional<z.ZodNumber>>;
}, z.core.$strict>;
export declare const featureInput: z.ZodObject<{
    analysis_id: z.ZodString;
    question: z.ZodString;
    max_inspected_classes: z.ZodDefault<z.ZodOptional<z.ZodNumber>>;
    max_inspected_methods: z.ZodDefault<z.ZodOptional<z.ZodNumber>>;
}, z.core.$strict>;
export declare const searchInput: z.ZodObject<{
    analysis_id: z.ZodString;
    query: z.ZodString;
    offset: z.ZodDefault<z.ZodOptional<z.ZodNumber>>;
    limit: z.ZodDefault<z.ZodOptional<z.ZodNumber>>;
}, z.core.$strict>;
export declare const reportInput: z.ZodObject<{
    analysis_id: z.ZodString;
    format: z.ZodDefault<z.ZodOptional<z.ZodEnum<{
        summary: "summary";
        json: "json";
        markdown: "markdown";
    }>>>;
    write: z.ZodDefault<z.ZodOptional<z.ZodBoolean>>;
}, z.core.$strict>;
export declare const helpText = "Static evidence only. The reader never executes the APK and never contacts a device, ADB, Frida or JEB.";
