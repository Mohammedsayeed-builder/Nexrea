import { describe, expect, it } from "vitest";
import {
  extractSearchTerms,
  scoreClass,
  scoreMethod,
} from "../../src/analysis/features.js";

describe("extractSearchTerms", () => {
  it("extracts weighted question terms and domain synonyms", () => {
    const terms = extractSearchTerms("How does login work in com.example.app.AuthActivity?");
    expect(terms.normalized_question).toContain("login");
    expect(terms.class_hint).toBe("com.example.app.AuthActivity");
    const byTerm = new Map(terms.terms.map((term) => [term.term, term]));
    expect(byTerm.get("com.example.app.AuthActivity")).toMatchObject({
      weight: 10,
      source: "class-hint",
    });
    expect(byTerm.get("login")?.weight).toBe(3);
    expect(byTerm.get("login")?.term).toBe("login");
    expect(byTerm.get("SignIn")?.source).toBe("synonym");
    expect(terms.terms.length).toBeLessThanOrEqual(10);
  });

  it("removes stopwords and short tokens", () => {
    const terms = extractSearchTerms("How does the app work with it?");
    expect(terms.terms.map((term) => term.term)).not.toContain("the");
    expect(terms.terms.map((term) => term.term)).not.toContain("app");
    expect(terms.terms.map((term) => term.term)).not.toContain("it");
    expect(terms.terms.map((term) => term.term)).not.toContain("does");
  });

  it("handles an empty question without inventing terms", () => {
    expect(extractSearchTerms("   ").terms).toEqual([]);
    expect(extractSearchTerms("").class_hint).toBeNull();
  });
});

describe("scoreClass", () => {
  const terms = extractSearchTerms("login authentication").terms;

  it("matches class name casing-insensitively", () => {
    const upper = scoreClass("com.example.LoginActivity", terms, []);
    const lower = scoreClass("com.example.loginActivity", terms, []);
    expect(upper.score).toBeGreaterThan(0);
    expect(lower.score).toBeGreaterThan(0);
    expect(upper.matched_terms).toContain("login");
  });

  it("rewards method-name matches and class-role suffixes", () => {
    const withoutMethod = scoreClass("com.example.Calculator", terms, []);
    const withMethod = scoreClass("com.example.Calculator", terms, ["performLogin"]);
    expect(withMethod.score).toBeGreaterThan(withoutMethod.score);
    const activity = scoreClass("com.example.HomeActivity", terms, []);
    expect(activity.score).toBeGreaterThan(withoutMethod.score);
  });

  it("does not claim a match for unrelated names", () => {
    const result = scoreClass("com.example.Calculator", terms, ["add"]);
    expect(result.matched_terms).toEqual([]);
    expect(result.score).toBe(0);
  });
});

describe("scoreMethod", () => {
  it("scores lifecycle and side-effect names", () => {
    expect(scoreMethod("onCreate", [])).toBe(3);
    expect(scoreMethod("loadUser", [])).toBe(2);
    expect(scoreMethod("onCreate", [{ term: "create", weight: 3, source: "question" }])).toBe(7);
    expect(scoreMethod("hashCode", [])).toBe(0);
  });
});
