export interface ReaderConfig {
    readonly stateDir: string;
    readonly reportsDir: string;
    readonly reaCommand: string;
    readonly reaArgs: readonly string[];
    readonly reaCwd: string | null;
    readonly reaEnv: Readonly<Record<string, string>>;
    readonly reaTimeoutMs: number;
    readonly maxOutputChars: number;
    readonly maxStoredEvidence: number;
    readonly maxGraphNodes: number;
    readonly maxGraphEdges: number;
}
export declare function loadConfig(env?: Readonly<Record<string, string | undefined>>): ReaderConfig;
export declare const config: ReaderConfig;
