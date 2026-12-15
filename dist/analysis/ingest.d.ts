import { ReaderError } from "../errors.js";
import type { ClassInspection, ComponentRecord, EvidenceRef, FlutterFacts, MethodInspection, NativeFacts, PackageFacts, ProjectionFacts, ReaderDiagnostic, ReferenceTrace, ResourceFacts, SignatureFacts } from "./types.js";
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
export declare function parseEvidence(outcome: ReaCallOutcome): ParsedEvidence;
export declare function evidenceRef(parsed: ParsedEvidence, catalog: ReaCatalog, tool: string): EvidenceRef;
export declare function outcomeError(outcome: ReaCallOutcome, required: boolean): ReaderError;
export declare function diagnosticFromError(error: ReaderError, tool: string | null): ReaderDiagnostic;
export declare function packageFacts(parsed: ParsedEvidence): PackageFacts | null;
export declare function componentRecord(raw: unknown, evidenceId: string): ComponentRecord | null;
export declare function componentsFromEvidence(parsed: ParsedEvidence): {
    components: ComponentRecord[];
    status: "complete" | "partial" | "unknown";
    total: number | null;
    note: string;
};
export interface ClassSearchFacts {
    readonly query: string;
    readonly matches: readonly string[];
    readonly total_classes: number | null;
    readonly next_offset: number | null;
    readonly duplicate_names: readonly string[];
    readonly coverage: string | null;
}
export declare function classSearchFacts(parsed: ParsedEvidence): ClassSearchFacts | null;
export declare function classInspection(parsed: ParsedEvidence, expectedClassName?: string | null): ClassInspection | null;
export declare function methodInspection(parsed: ParsedEvidence): MethodInspection | null;
export declare function referenceTrace(parsed: ParsedEvidence, expectedClassName?: string | null, expectedMethodName?: string | null): ReferenceTrace | null;
export declare function signatureFacts(parsed: ParsedEvidence): SignatureFacts | null;
export declare function resourceFacts(parsed: ParsedEvidence): ResourceFacts | null;
export declare function nativeFacts(parsed: ParsedEvidence): NativeFacts | null;
export declare function flutterFacts(parsed: ParsedEvidence): FlutterFacts | null;
export interface AndroidGraphProjection extends ProjectionFacts {
}
export declare function androidGraphProjection(parsed: ParsedEvidence): ProjectionFacts | null;
export declare function sourceSnippetHasUrl(source: string): string[];
