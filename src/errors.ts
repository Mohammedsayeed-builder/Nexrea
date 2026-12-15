export const READER_ERROR_CODES = [
  "INVALID_INPUT",
  "REA_NOT_CONNECTED",
  "REA_VERSION_UNSUPPORTED",
  "REA_REQUIRED_TOOL_MISSING",
  "REA_TOOL_SCHEMA_CHANGED",
  "REA_PROVIDER_UNAVAILABLE",
  "APK_INPUT_REJECTED",
  "REA_ANALYSIS_FAILED",
  "REA_ANALYSIS_PARTIAL",
  "EVIDENCE_REFERENCE_UNRESOLVED",
  "TOOL_NAME_COLLISION",
  "UPSTREAM_SHUTDOWN",
  "READER_ANALYSIS_NOT_FOUND",
  "READER_STATE_ERROR",
  "REPORT_EXPORT_FAILED",
  "UNSUPPORTED_OPERATION",
  "INTERNAL_ERROR",
] as const;

export type ReaderErrorCode = (typeof READER_ERROR_CODES)[number];

export interface ErrorRemediation {
  action: string;
}

export class ReaderError extends Error {
  readonly code: ReaderErrorCode;
  readonly details: Record<string, unknown>;
  readonly remediation: ErrorRemediation | null;
  readonly retryable: boolean;

  constructor(
    code: ReaderErrorCode,
    message: string,
    options: {
      details?: Record<string, unknown>;
      remediation?: string;
      retryable?: boolean;
      cause?: unknown;
    } = {},
  ) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = "ReaderError";
    this.code = code;
    this.details = options.details ?? {};
    this.remediation = options.remediation ? { action: options.remediation } : null;
    this.retryable = options.retryable ?? false;
  }

  toJSON(): Record<string, unknown> {
    return {
      error: {
        code: this.code,
        message: this.message,
        retryable: this.retryable,
        remediation: this.remediation,
        details: this.details,
      },
    };
  }
}

export const readerError = (
  code: ReaderErrorCode,
  message: string,
  options?: ConstructorParameters<typeof ReaderError>[2],
): ReaderError => new ReaderError(code, message, options);

export function isReaderError(value: unknown): value is ReaderError {
  return value instanceof ReaderError;
}

export function errorMessage(value: unknown): string {
  if (value instanceof Error) return value.message;
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}
