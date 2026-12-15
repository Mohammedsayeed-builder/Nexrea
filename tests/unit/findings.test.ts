import { describe, expect, it } from "vitest";
import { buildFindings, type FindingInput } from "../../src/analysis/findings.js";
import type { IntentFilterRecord } from "../../src/analysis/types.js";
import { component, packageFacts, record } from "./fixtures.js";

const launcherFilter: IntentFilterRecord = {
  actions: ["android.intent.action.MAIN"],
  categories: ["android.intent.category.LAUNCHER", "android.intent.category.BROWSABLE"],
  data: [
    {
      scheme: "https",
      host: "example.com",
      port: null,
      path: "/open",
      path_prefix: null,
      path_pattern: null,
      mime_type: null,
    },
  ],
  coverage: "complete",
};

function input(overrides: Partial<FindingInput> = {}): FindingInput {
  return {
    packageFacts: packageFacts(),
    components: [
      component({
        kind: "activity",
        name: "com.example.app.MainActivity",
        exported: true,
        intent_filter_count: 1,
        actions: ["android.intent.action.MAIN"],
        categories: ["android.intent.category.LAUNCHER"],
        intent_filters: [launcherFilter],
        authorities: null,
      }),
      component({
        kind: "provider",
        name: "com.example.app.DataProvider",
      }),
      component({
        kind: "activity",
        name: "com.example.app.HiddenActivity",
        exported: false,
        exported_default: false,
        permission: "com.example.permission.INTERNAL",
        permission_source: "declared",
        intent_filter_count: 0,
        actions: [],
        categories: [],
        intent_filters: [],
        authorities: null,
      }),
    ],
    signature: {
      schemes: { v2: { present: true, signers: 1 } },
      signer_count: 1,
      signer_certificate_sha256: ["abc"],
      verified: false,
      evidence_id: "ev_signature",
      limitations: [],
    },
    resources: null,
    native: {
      declarations: 1,
      libraries: 1,
      candidates: 1,
      bindings: 1,
      library_names: ["lib/arm64-v8a/libexample.so"],
      native_libraries_from_inventory: [],
      dex_entries: [],
      runtime_families: [],
      evidence_ids: ["ev_jni"],
      limitations: [],
    },
    flutter: null,
    projectionNativeLibraries: ["lib/arm64-v8a/libexample.so"],
    projectionEvidenceId: "ev_projection",
    resourceFiles: ["resources.arsc"],
    dexFiles: ["classes.dex"],
    runtimeFamilies: ["dalvik-art"],
    inspectedClassCount: 2,
    inspectedMethodCount: 3,
    featureStatuses: ["supported"],
    ...overrides,
  };
}

describe("buildFindings", () => {
  it("labels static declarations as facts and derived exposure as derivations", () => {
    const bundle = buildFindings(input());
    const surface = bundle.findings.find(
      (finding) => finding.title.startsWith("Exported component surface"),
    );
    expect(surface?.kind).toBe("derivation");
    expect(surface?.review_priority).toBe("high");
    expect(bundle.findings.find((finding) => finding.category === "permission")?.kind).toBe("fact");
    expect(bundle.findings.find((finding) => finding.category === "signing")?.kind).toBe("fact");
    expect(bundle.findings.find((finding) => finding.category === "native")?.kind).toBe("fact");
    expect(bundle.findings.find((finding) => finding.category === "component")?.title).toContain(
      "URI/deep-link",
    );
    expect(
      bundle.findings.find((finding) => finding.category === "component")?.statement,
    ).toContain("https://example.com/open");
  });

  it("keeps every finding evidence-grounded and prioritized labels explicit", () => {
    const bundle = buildFindings(input());
    for (const finding of bundle.findings) {
      expect(["fact", "derivation", "hypothesis", "unknown"]).toContain(finding.kind);
      expect(["low", "medium", "high"]).toContain(finding.confidence);
      expect(["low", "medium", "high"]).toContain(finding.review_priority);
      expect(finding.finding_id).toMatch(/^apf_[0-9a-f]{32}$/u);
    }
    const native = bundle.findings.find((finding) => finding.category === "native");
    expect(native?.evidence_refs).toContain("ev_jni");
    expect(native?.evidence_refs).toContain("ev_projection");
  });

  it("records unknowns, limitations and next investigations without overclaiming", () => {
    const bundle = buildFindings(input());
    expect(bundle.unknowns).toContain("Runtime behavior, dynamic code loading and reflection targets are unknown.");
    expect(bundle.unknowns).toContain("APK signer identity and authenticity are unverified.");
    expect(bundle.unknowns.join(" ")).toMatch(/Native library behavior/u);
    expect(bundle.limitations.length).toBeGreaterThan(0);
    expect(bundle.next_investigations.join(" ")).toMatch(/apksigner/u);
    expect(bundle.observations.some((observation) => observation.kind === "fact")).toBe(true);
    expect(bundle.observations.some((observation) => observation.kind === "derivation")).toBe(true);
  });

  it("does not emit a permission finding when no sensitive permission is requested", () => {
    const bundle = buildFindings(
      input({
        packageFacts: packageFacts({ permissions: ["android.permission.INTERNET"] }),
      }),
    );
    expect(bundle.findings.some((finding) => finding.category === "permission")).toBe(false);
  });

  it("flags absent resource and signature evidence as explicit unknowns", () => {
    const bundle = buildFindings(input({ resources: null, signature: null }));
    expect(bundle.unknowns).toContain("APK signing metadata was not inspected.");
    expect(bundle.unknowns.join(" ")).toMatch(/Resource\/string evidence is absent/u);
    expect(bundle.limitations.join(" ")).toMatch(/Resource tables and localized strings were not decoded/u);
    expect(bundle.findings.some((finding) => finding.category === "signing")).toBe(false);
  });

  it("works with an empty analysis without fabricating findings", () => {
    const bundle = buildFindings(
      input({
        packageFacts: null,
        components: [],
        signature: null,
        resources: null,
        native: null,
        flutter: null,
        projectionNativeLibraries: [],
        projectionEvidenceId: null,
        resourceFiles: [],
        dexFiles: [],
        runtimeFamilies: [],
        inspectedClassCount: 0,
        inspectedMethodCount: 0,
        featureStatuses: [],
      }),
    );
    expect(bundle.findings).toEqual([]);
    expect(bundle.observations).toEqual([]);
    expect(bundle.unknowns.length).toBeGreaterThan(0);
  });
});
