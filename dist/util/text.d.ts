export declare const clampText: (value: string, maxChars: number) => string;
export declare const oneLine: (value: string, maxChars?: number) => string;
export declare function pageOf<T>(items: readonly T[], offset: number, limit: number): {
    items: T[];
    total: number;
    offset: number;
    limit: number;
    next_offset: number | null;
};
export declare const isRecord: (value: unknown) => value is Record<string, unknown>;
export declare function asString(value: unknown): string | null;
export declare function asNumber(value: unknown): number | null;
export declare function asBoolean(value: unknown): boolean | null;
export declare function asArray(value: unknown): unknown[];
export declare function uniqueStrings(values: readonly (string | null | undefined)[]): string[];
export declare const nowIso: () => string;
