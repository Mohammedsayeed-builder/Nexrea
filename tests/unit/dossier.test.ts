import { describe, expect, it } from "vitest";
import { buildDossier, renderMarkdown } from "../../src/analysis/dossier.js";
import type { AnalysisRecord, Finding } from "../../src/analysis/types.js";
import { component, record } from "./fixtures.js";

const finding = (overrides: Partial<Finding>): Finding => ({
  finding_id: "apf_0123456789abcdef0123456789abcdef",
  category: "attack-surface",
  title: "Exported component surface",
  statement: "One component is exported.",
  kind: "derivation",
  confidence: "medium",
  review_priority: "medium",
  evidence_refs: ["ev_component"],
  limitations: ["Static declaration only."],
  ...overrides,
});

describe("buildDossier", () => {
  it("preserves target digest, coverage, findings, evidence and unknowns", () => {
    const input = record({
      findings: [
        finding({ review_priority: "low", title: "Low priority" }),
        finding({ review_priority: "high", title: "High priority", kind: "fact" }),
      ],
      observations: [],
    });
    const dossier = buildDossier(input);
    expect(dossier.report_schema_version).toBe("1.0");
    expect(dossier.analysis_id).toBe(input.analysis_id);
    expect(dossier.target).toMatchObject({
      filename: "example.apk",
      sha256: input.apk.sha256,
      upstream_sha256: input.upstream_target_sha256,
      digest_matches: true,
    });
    expect(dossier.counts.components).toBe(1);
    expect(dossier.counts.exported_components).toBe(1);
    expect(dossier.coverage.signature).toBe("not-inspected");
    expect(dossier.findings.counts).toMatchObject({
      total: 2,
      high: 1,
      low: 1,
      facts: 1,
      derivations: 1,
    });
    expect(dossier.findings.items[0]?.title).toBe("High priority");
    expect(dossier.components.exported_without_permission).toBe(1);
    expect(dossier.permissions).toContain("android.permission.CAMERA");
    expect(dossier.evidence.stored).toBe(1);
    expect(dossier.limitations).toContain("Static only.");
    expect(dossier.unknowns).toContain("Runtime behavior is unknown.");
    expect(dossier.disclaimer).toMatch(/not executed/u);
    expect(dossier.disclaimer).toMatch(/not vulnerability or malware verdicts/u);
  });

  it("reports unresolved evidence references without hiding them", () => {
    const dossier = buildDossier(
      record({
        findings: [finding({ evidence_refs: ["ev_missing"] })],
        observations: [
          {
            observation_id: "apo_1",
            kind: "fact",
            statement: "Observation",
            confidence: "high",
            evidence_refs: ["ev_unknown"],
            reasoning_summary: "Synthetic.",
            limitations: [],
          },
        ],
      }),
    );
    expect(dossier.integrity).toMatchObject({
      referenced_evidence_count: 2,
      stored_evidence_count: 1,
      unresolved_evidence_count: 2,
    });
    expect(dossier.integrity.unresolved_evidence_refs).toEqual(
      expect.arrayContaining(["ev_missing", "ev_unknown"]),
    );
  });

  it("bounds large collections and records truncation explicitly", () => {
    const dossier = buildDossier(
      record({
        components: Array.from({ length: 30 }, (_, index) =>
          component({
            kind: "activity",
            name: `com.example.Activity${index}`,
            evidence_id: `ev_component_${index}`,
            authorities: null,
          }),
        ),
        limitations: Array.from({ length: 60 }, (_, index) => `limitation ${index}`),
      }),
    );
    expect(dossier.components.sample).toHaveLength(20);
    expect(dossier.limitations).toHaveLength(40);
  });
});

describe("renderMarkdown", () => {
  it("renders a static-only dossier with digest and evidence provenance", () => {
    const input = record({
      findings: [finding({ evidence_refs: ["ev_component"] })],
      resources: {
        status: "partial",
        string_count: 10,
        table_count: 1,
        locales: ["en"],
        sample_strings: [{ name: "app_name", value: "Example", locale: "en" }],
        evidence_id: "ev_resources",
        limitations: [],
      },
      signature: {
        schemes: { v2: { present: true } },
        signer_count: 1,
        signer_certificate_sha256: ["cert"],
        verified: false,
        evidence_id: "ev_signature",
        limitations: [],
      },
    });
    const markdown = renderMarkdown(input, buildDossier(input));
    expect(markdown).toContain("# APK Understanding Dossier — example.apk");
    expect(markdown).toContain("**Static only.**");
    expect(markdown).toContain(input.apk.sha256);
    expect(markdown).toContain("## Coverage");
    expect(markdown).toContain("## Findings");
    expect(markdown).toContain("## Component surface");
    expect(markdown).toContain("## Permissions");
    expect(markdown).toContain("## Resources");
    expect(markdown).toContain("## Evidence index");
    expect(markdown).toContain("ev_component");
    expect(markdown).toContain("ev_resources");
    expect(markdown).toContain("| app_name | Example |");
    expect(markdown).toContain("No signature, certificate chain");
    expect(markdown).not.toContain("undefined");
  });

  it("renders explicit placeholders for an empty analysis", () => {
    const input = record({
      package: null,
      components: [],
      components_coverage: {
        status: "unknown",
        returned: 0,
        total: null,
        note: "No component page was read.",
      },
      evidence: [],
      findings: [],
      observations: [],
      features: [],
      workflows: [],
      limitations: [],
      unknowns: [],
      next_investigations: [],
      diagnostics: [],
      plan: [],
    });
    const markdown = renderMarkdown(input, buildDossier(input));
    expect(markdown).toContain("_No findings were assembled._");
    expect(markdown).toContain("_No observations._");
    expect(markdown).toContain("_No feature question was investigated._");
    expect(markdown).toContain("_No bounded workflow trace was requested._");
    expect(markdown).toContain("_No manifest permissions were projected._");
    expect(markdown).toContain("_Resources were not decoded._");
    expect(markdown).not.toContain("undefined");
  });
});
