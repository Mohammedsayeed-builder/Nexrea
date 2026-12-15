import type { ToolAnnotations } from "@modelcontextprotocol/sdk/types.js";
import type { ProgressUpdate, ReaderService } from "../analysis/orchestrator.js";
export interface ToolCallContext {
    readonly signal?: AbortSignal;
    readonly onProgress?: (update: ProgressUpdate) => void;
}
export interface ReaderTool {
    readonly name: string;
    readonly title: string;
    readonly description: string;
    readonly inputSchema: Record<string, unknown>;
    readonly annotations: ToolAnnotations;
    readonly handler: (args: unknown, context: ToolCallContext) => Promise<unknown>;
}
export declare function readerToolDefinitions(service: ReaderService): readonly ReaderTool[];
