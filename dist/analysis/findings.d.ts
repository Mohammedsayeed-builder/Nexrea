import type { ComponentRecord, Finding, FlutterFacts, NativeFacts, PackageFacts, ReaderObservation, ResourceFacts, SignatureFacts } from "./types.js";
export interface FindingInput {
    readonly packageFacts: PackageFacts | null;
    readonly components: readonly ComponentRecord[];
    readonly signature: SignatureFacts | null;
    readonly resources: ResourceFacts | null;
    readonly native: NativeFacts | null;
    readonly flutter: FlutterFacts | null;
    readonly projectionNativeLibraries: readonly string[];
    readonly projectionEvidenceId: string | null;
    readonly resourceFiles: readonly string[];
    readonly dexFiles: readonly string[];
    readonly runtimeFamilies: readonly string[];
    readonly inspectedClassCount: number;
    readonly inspectedMethodCount: number;
    readonly featureStatuses: readonly string[];
}
export interface FindingBundle {
    readonly findings: readonly Finding[];
    readonly observations: readonly ReaderObservation[];
    readonly limitations: readonly string[];
    readonly unknowns: readonly string[];
    readonly next_investigations: readonly string[];
}
export declare function buildFindings(input: FindingInput): FindingBundle;
