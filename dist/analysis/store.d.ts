import { type ReaderConfig } from "../config.js";
import type { AnalysisRecord } from "./types.js";
export declare class AnalysisStore {
    #private;
    constructor(options?: {
        config?: ReaderConfig;
    });
    get directory(): string;
    ensureDirectories(): Promise<void>;
    save(record: AnalysisRecord): Promise<void>;
    get(analysisId: string): Promise<AnalysisRecord>;
    has(analysisId: string): Promise<boolean>;
    list(limit?: number): Promise<readonly AnalysisRecord[]>;
}
