export interface SearchTerm {
    readonly term: string;
    readonly weight: number;
    readonly source: "question" | "synonym" | "class-hint";
}
export interface TermSet {
    readonly terms: readonly SearchTerm[];
    readonly class_hint: string | null;
    readonly normalized_question: string;
}
export declare function extractSearchTerms(question: string): TermSet;
export interface ClassScore {
    readonly score: number;
    readonly matched_terms: readonly string[];
}
export declare function scoreClass(className: string, terms: readonly SearchTerm[], methodNames: readonly string[]): ClassScore;
export declare function scoreMethod(methodName: string, terms: readonly SearchTerm[]): number;
