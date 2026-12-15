export declare const READER_ERROR_CODES: readonly ["INVALID_INPUT", "REA_NOT_CONNECTED", "REA_VERSION_UNSUPPORTED", "REA_REQUIRED_TOOL_MISSING", "REA_TOOL_SCHEMA_CHANGED", "REA_PROVIDER_UNAVAILABLE", "APK_INPUT_REJECTED", "REA_ANALYSIS_FAILED", "REA_ANALYSIS_PARTIAL", "EVIDENCE_REFERENCE_UNRESOLVED", "TOOL_NAME_COLLISION", "UPSTREAM_SHUTDOWN", "READER_ANALYSIS_NOT_FOUND", "READER_STATE_ERROR", "REPORT_EXPORT_FAILED", "UNSUPPORTED_OPERATION", "INTERNAL_ERROR"];
export type ReaderErrorCode = (typeof READER_ERROR_CODES)[number];
export interface ErrorRemediation {
    action: string;
}
export declare class ReaderError extends Error {
    readonly code: ReaderErrorCode;
    readonly details: Record<string, unknown>;
    readonly remediation: ErrorRemediation | null;
    readonly retryable: boolean;
    constructor(code: ReaderErrorCode, message: string, options?: {
        details?: Record<string, unknown>;
        remediation?: string;
        retryable?: boolean;
        cause?: unknown;
    });
    toJSON(): Record<string, unknown>;
}
export declare const readerError: (code: ReaderErrorCode, message: string, options?: ConstructorParameters<typeof ReaderError>[2]) => ReaderError;
export declare function isReaderError(value: unknown): value is ReaderError;
export declare function errorMessage(value: unknown): string;
