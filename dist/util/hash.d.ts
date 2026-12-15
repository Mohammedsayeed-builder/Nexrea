export declare const sha256Text: (value: string) => string;
export declare const sha256Json: (value: unknown) => string;
export declare function sha256File(path: string): Promise<string>;
export declare function stableStringify(value: unknown): string;
export declare function newId(prefix: string): string;
export declare function stableId(prefix: string, value: unknown): string;
export declare function fileSize(path: string): Promise<number>;
