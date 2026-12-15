import type { ClassInspection, ComponentRecord, FeatureAnalysis, Graph, MethodInspection, PackageFacts, ReferenceTrace, SignatureFacts } from "./types.js";
import type { AndroidGraphProjection } from "./ingest.js";
export interface GraphBuildInput {
    readonly packageFacts: PackageFacts | null;
    readonly components: readonly ComponentRecord[];
    readonly classes: readonly ClassInspection[];
    readonly methods: readonly MethodInspection[];
    readonly traces: readonly ReferenceTrace[];
    readonly signature: SignatureFacts | null;
    readonly projection: AndroidGraphProjection | null;
    readonly features: readonly FeatureAnalysis[];
    readonly maxNodes: number;
    readonly maxEdges: number;
}
export declare function buildGraph(input: GraphBuildInput): Graph;
