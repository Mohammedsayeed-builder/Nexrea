import { type CallToolResult, type Tool } from "@modelcontextprotocol/sdk/types.js";
import { type ReaderConfig } from "../config.js";
export declare const TESTED_REA_VERSION = "7.1.0";
export declare const TESTED_REA_COMMIT = "57fb885602b99388366fd3a55d2c0dbf3ac12ac3";
export interface ReaServerIdentity {
    readonly name: string;
    readonly version: string;
    readonly title?: string;
}
export interface ReaCatalog {
    readonly server: ReaServerIdentity;
    readonly protocol_version: string | null;
    readonly tools: readonly Tool[];
    readonly tool_count: number;
    readonly schema_fingerprints: Readonly<Record<string, string>>;
    readonly listed_at: string;
    readonly pages: number;
}
export interface ReaToolError {
    readonly code: string;
    readonly message: string;
    readonly retryable: boolean;
    readonly category?: string;
    readonly remediation?: unknown;
    readonly details?: unknown;
}
export interface ReaCallOutcome {
    readonly tool: string;
    readonly ok: boolean;
    readonly is_error: boolean;
    readonly duration_ms: number;
    readonly evidence: Record<string, unknown> | null;
    readonly text: string;
    readonly error: ReaToolError | null;
}
export interface CallOptions {
    readonly signal?: AbortSignal;
    readonly timeoutMs?: number;
    readonly onProgress?: (update: {
        progress: number;
        total?: number;
        message?: string;
    }) => void;
}
export declare class ReaMcpClient {
    #private;
    constructor(options?: {
        config?: ReaderConfig;
    });
    get config(): ReaderConfig;
    get catalog(): ReaCatalog | null;
    get isConnected(): boolean;
    ensureConnected(): Promise<ReaCatalog>;
    connect(): Promise<ReaCatalog>;
    callTool(name: string, args: Record<string, unknown>, options?: CallOptions): Promise<ReaCallOutcome>;
    callToolRaw(name: string, args: Record<string, unknown>, options?: CallOptions): Promise<CallToolResult>;
    close(): Promise<void>;
    get isClosing(): boolean;
}
