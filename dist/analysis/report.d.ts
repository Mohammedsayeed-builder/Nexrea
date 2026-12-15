export interface WriteReportOptions {
    readonly reportsDir: string;
    readonly analysisId: string;
    readonly extension: "json" | "md";
    readonly content: string;
}
export declare function writeReportFile(options: WriteReportOptions): Promise<string>;
