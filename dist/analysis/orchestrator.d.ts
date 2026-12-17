import { type ReaderConfig } from "../config.js";
import { type CapabilityCheckResult } from "../rea/capabilities.js";
import { ReaMcpClient } from "../rea/client.js";
import { AnalysisStore } from "./store.js";
import type { AnalysisRecord, FeatureAnalysis, Finding, ReaderDiagnostic } from "./types.js";
import { READER_NAME, READER_VERSION } from "../version.js";
export { READER_NAME, READER_VERSION };
export interface ProgressUpdate {
    readonly progress: number;
    readonly total?: number;
    readonly message?: string;
}
export interface OperationOptions {
    readonly signal?: AbortSignal;
    readonly onProgress?: (update: ProgressUpdate) => void;
}
export interface AnalyzeRequest {
    readonly path: string;
    readonly profile?: "quick" | "deep";
    readonly question?: string;
    readonly include_resources?: boolean;
    readonly include_signature?: boolean;
    readonly include_native?: boolean;
    readonly include_flutter?: boolean;
    readonly include_graph?: boolean;
    readonly max_components?: number;
    readonly max_inspected_classes?: number;
    readonly max_inspected_methods?: number;
}
export interface AnalyzeResult {
    readonly analysis_id: string;
    readonly status: AnalysisRecord["status"];
    readonly summary: Record<string, unknown>;
    readonly diagnostics: readonly ReaderDiagnostic[];
    readonly next: string;
}
export interface ReaderServiceOptions {
    readonly config?: ReaderConfig;
    readonly client?: ReaMcpClient;
    readonly store?: AnalysisStore;
}
export declare class ReaderService {
    #private;
    constructor(options?: ReaderServiceOptions);
    get client(): ReaMcpClient;
    get store(): AnalysisStore;
    capabilities(options?: OperationOptions): Promise<CapabilityCheckResult & Record<string, unknown>>;
    listAnalyses(options?: {
        limit?: number;
    }): Promise<Record<string, unknown>>;
    analyze(request: AnalyzeRequest, options?: OperationOptions): Promise<AnalyzeResult>;
    summary(analysisId: string): Promise<Record<string, unknown>>;
    components(analysisId: string, query?: {
        offset?: number;
        limit?: number;
        search?: string;
        kind?: string;
        exported?: boolean;
        missing_permission?: boolean;
    }): Promise<Record<string, unknown>>;
    findings(analysisId: string, query?: {
        offset?: number;
        limit?: number;
        category?: Finding["category"];
        priority?: Finding["review_priority"];
        kind?: Finding["kind"];
        include_observations?: boolean;
    }): Promise<Record<string, unknown>>;
    features(analysisId: string, query?: {
        offset?: number;
        limit?: number;
        status?: FeatureAnalysis["status"];
    }): Promise<Record<string, unknown>>;
    evidence(analysisId: string, query?: {
        offset?: number;
        limit?: number;
        tool?: string;
        evidence_id?: string;
    }): Promise<Record<string, unknown>>;
    graph(analysisId: string, query?: {
        offset?: number;
        limit?: number;
        edge_offset?: number;
        edge_limit?: number;
        node_type?: string;
        edge_kind?: string;
        node_id?: string;
    }): Promise<Record<string, unknown>>;
    classes(analysisId: string, query?: {
        offset?: number;
        limit?: number;
        search?: string;
    }): Promise<Record<string, unknown>>;
    inspectClass(analysisId: string, className: string, options?: OperationOptions & {
        method_limit?: number;
        include_fields?: boolean;
    }): Promise<Record<string, unknown>>;
    inspectMethod(analysisId: string, className: string, methodName: string, options?: OperationOptions & {
        overload_index?: number;
    }): Promise<Record<string, unknown>>;
    traceReferences(analysisId: string, className: string, options?: OperationOptions & {
        method_name?: string;
        overload_index?: number;
        reference_limit?: number;
    }): Promise<Record<string, unknown>>;
    traceWorkflow(analysisId: string, targetClass: string, options?: OperationOptions & {
        target_method?: string;
        overload_index?: number;
        max_depth?: number;
        max_nodes?: number;
    }): Promise<Record<string, unknown>>;
    investigateFeature(analysisId: string, question: string, options?: OperationOptions & {
        max_inspected_classes?: number;
        max_inspected_methods?: number;
    }): Promise<Record<string, unknown>>;
    search(analysisId: string, query: string, options?: OperationOptions & {
        offset?: number;
        limit?: number;
    }): Promise<Record<string, unknown>>;
    report(analysisId: string, format: "summary" | "json" | "markdown", options?: {
        write?: boolean;
    }): Promise<Record<string, unknown>>;
    close(): Promise<void>;
}
