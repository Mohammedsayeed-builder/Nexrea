import { type CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import type { ReaderConfig } from "../config.js";
import type { ReaderService } from "../analysis/orchestrator.js";
import type { ReaCatalog } from "../rea/client.js";
import { type ReaderTool } from "../tools/reader.js";
export interface ReaderServerBundle {
    readonly server: Server;
    readonly tools: readonly ReaderTool[];
}
export declare function callReaderTool(tool: ReaderTool, args: unknown, extra: {
    readonly signal: AbortSignal;
    readonly _meta?: {
        readonly progressToken?: string | number;
    };
    readonly sendNotification: (notification: {
        method: "notifications/progress";
        params: {
            progressToken: string | number;
            progress: number;
            total?: number;
            message?: string;
        };
    }) => Promise<void>;
}, maxChars: number): Promise<CallToolResult>;
export declare function createReaderServer(service: ReaderService, config: ReaderConfig): ReaderServerBundle;
export declare function assertNoCollisions(catalog: ReaCatalog, readerTools: readonly ReaderTool[]): void;
export declare function createCombinedServer(service: ReaderService, catalog: ReaCatalog, config: ReaderConfig): ReaderServerBundle;
export declare function installShutdown(options: {
    server: Server;
    service: ReaderService;
    label: string;
}): void;
