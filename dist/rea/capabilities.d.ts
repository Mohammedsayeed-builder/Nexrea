import { type ReaCatalog, type ReaMcpClient } from "./client.js";
export interface RequiredToolContract {
    readonly name: string;
    readonly required_properties: readonly string[];
    readonly string_properties: readonly string[];
    readonly purpose: string;
}
export declare const REQUIRED_TOOLS: readonly RequiredToolContract[];
export interface CapabilityStatus {
    readonly name: string;
    readonly present: boolean;
    readonly purpose?: string;
    readonly schema_ok?: boolean;
    readonly issues?: readonly string[];
}
export interface OptionalCapabilityGroup {
    readonly id: string;
    readonly tools: readonly string[];
    readonly purpose: string;
    readonly requires_provider: boolean;
}
export declare const OPTIONAL_GROUPS: readonly OptionalCapabilityGroup[];
export interface CompatibilityReport {
    readonly status: "compatible" | "compatible-with-warnings" | "unsupported" | "unknown";
    readonly tested_version: string;
    readonly tested_commit: string;
    readonly discovered_version: string | null;
    readonly major: number | null;
    readonly warnings: readonly string[];
    readonly required: readonly CapabilityStatus[];
    readonly optional: readonly (CapabilityStatus & {
        id: string;
        purpose: string;
        requires_provider: boolean;
    })[];
    readonly missing_required: readonly string[];
    readonly schema_issues: readonly string[];
    readonly tool_count: number;
    readonly catalog_fingerprint: string;
    readonly schema_fingerprints: Readonly<Record<string, string>>;
}
export declare function buildCompatibilityReport(catalog: ReaCatalog): CompatibilityReport;
export declare function assertCompatible(report: CompatibilityReport): void;
export interface ProviderReadiness {
    readonly id: string;
    readonly status: "ready" | "unavailable" | "configured-unverified" | "not-detected";
    readonly detail: string;
    readonly evidence_id?: string;
    readonly remediation?: string;
}
export interface CapabilityCheckResult {
    readonly connected: boolean;
    readonly server: {
        name: string;
        version: string;
        title?: string;
    };
    readonly tool_count: number;
    readonly compatibility: CompatibilityReport;
    readonly providers: readonly ProviderReadiness[];
    readonly dynamic_tools_note: string;
    readonly diagnostics: readonly string[];
}
export declare function inspectCapabilities(client: ReaMcpClient, options?: {
    probeApktool?: boolean;
    signal?: AbortSignal;
}): Promise<CapabilityCheckResult>;
