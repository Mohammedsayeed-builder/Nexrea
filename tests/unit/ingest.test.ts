import { describe, expect, it } from "vitest";
import {
  androidGraphProjection,
  classInspection,
  classSearchFacts,
  componentsFromEvidence,
  diagnosticFromError,
  evidenceRef,
  flutterFacts,
  methodInspection,
  nativeFacts,
  outcomeError,
  packageFacts,
  parseEvidence,
  referenceTrace,
  resourceFacts,
  signatureFacts,
  sourceSnippetHasUrl,
} from "../../src/analysis/ingest.js";
import { ReaderError } from "../../src/errors.js";
import type { ReaCallOutcome, ReaCatalog } from "../../src/rea/client.js";
import { loadEvidence, outcomeFor } from "./helpers.js";

const parsed = (name: string) => parseEvidence(outcomeFor(loadEvidence(name)));

const catalog: ReaCatalog = {
  server: { name: "rea", version: "7.1.0" },
  tools: [],
  tool_count: 0,
  schema_fingerprints: {},
};

describe("parseEvidence", () => {
  it("preserves evidence identity, provider, digest and limitation provenance", () => {
    const facts = parsed("package-summary.json");
    expect(facts.evidenceId).toMatch(/^ev_[0-9a-f]{64}$/u);
    expect(facts.retainedEvidenceId).toMatch(/^ev_[0-9a-f]{64}$/u);
    expect(facts.retainedEvidenceId).not.toBe(facts.evidenceId);
    expect(facts.targetSha256).toBe(
      "a9eecf37b26cd084855c530db81c2bb1b91f4c1b095a04f47aa7c20e2791f686",
    );
    expect(facts.providerId).toBe("rea-analysis-view");
    expect(facts.operation).toBe("inspect_analysis_view");
    expect(facts.confidence).toBe("derived");
    expect(facts.authority).toBe("shipped-artifact");
    expect(facts.limitations.length).toBeGreaterThan(0);
    expect(facts.summary?.package_name).toBe("io.appium.android.apis");
  });

  it("fails closed when Evidence is missing or has no evidence id", () => {
    const noEvidence: ReaCallOutcome = {
      tool: "inspect_android_package",
      ok: true,
      is_error: false,
      duration_ms: 1,
      evidence: null,
      text: "not-json",
      error: null,
    };
    expect(() => parseEvidence(noEvidence)).toThrowError(ReaderError);
    expect(() => parseEvidence(noEvidence)).toThrowError(/no structured Evidence/u);

    const noId = outcomeFor({ normalized_result: {} }, "inspect_android_package");
    expect(() => parseEvidence(noId)).toThrowError(/without evidence_id/u);
  });

  it("derives evidence references without losing the parent linkage", () => {
    const facts = parsed("class-summary.json");
    const ref = evidenceRef(facts, catalog, "inspect_analysis_view");
    expect(ref.evidence_id).toBe(facts.evidenceId);
    expect(ref.upstream_server).toBe("rea");
    expect(ref.upstream_server_version).toBe("7.1.0");
    expect(ref.upstream_tool).toBe("inspect_analysis_view");
    expect(ref.parent_evidence_id).toBe(facts.retainedEvidenceId);
    expect(ref.provider).toBe("rea-analysis-view");
    expect(ref.provider_version).toBe("1");
    expect(ref.subject_sha256).toBe(facts.targetSha256);
    expect(ref.recorded_at).toMatch(/^\d{4}-\d{2}-\d{2}T/u);

    const direct = evidenceRef(parsed("class-search.json"), catalog, "search_android_classes");
    expect(direct.parent_evidence_id).toBeNull();
  });
});

describe("packageFacts", () => {
  it("parses the real ApiDemos package summary", () => {
    const facts = packageFacts(parsed("package-summary.json"));
    expect(facts).not.toBeNull();
    expect(facts?.package_name).toBe("io.appium.android.apis");
    expect(facts?.version_name).toBe("6.0.18");
    expect(facts?.version_code).toBe("44");
    expect(facts?.min_sdk).toBe("26");
    expect(facts?.target_sdk).toBe("33");
    expect(facts?.permissions).toHaveLength(14);
    expect(facts?.permissions).toContain("android.permission.READ_CONTACTS");
    expect(facts?.class_count).toBe(2876);
    expect(facts?.resource_count).toBe(869);
    expect(facts?.manifest_status).toBe("complete");
    expect(facts?.manifest_bytes).toBe(152519);
    expect(facts?.manifest_text_available).toBe(false);
    expect(facts?.component_counts).toEqual({
      activity: 331,
      "activity-alias": 2,
      service: 11,
      receiver: 7,
      provider: 4,
    });
    expect(facts?.engine?.name).toBe("jadx-headless-mcp");
    expect(facts?.evidence_id).toMatch(/^ev_/u);
    expect(facts?.retained_evidence_id).toMatch(/^ev_/u);
  });

  it("returns null for an unrelated summary", () => {
    expect(packageFacts(parsed("inventory-summary.json"))).toBeNull();
  });
});

describe("componentsFromEvidence", () => {
  it("pages the real manifest projection and preserves export defaults", () => {
    const page = componentsFromEvidence(parsed("components-view.json"));
    expect(page.components).toHaveLength(5);
    expect(page.total).toBe(355);
    expect(page.status).toBe("complete");
    const launcher = page.components[0];
    expect(launcher?.kind).toBe("activity");
    expect(launcher?.name).toBe("io.appium.android.apis.ApiDemos");
    expect(launcher?.exported).toBe(true);
    expect(launcher?.exported_default).toBe(true);
    expect(launcher?.authorities).toBeNull();
    expect(launcher?.actions).toContain("android.intent.action.MAIN");
    expect(launcher?.intent_filters[0]?.categories).toContain(
      "android.intent.category.LAUNCHER",
    );
    expect(launcher?.location).toEqual({ line: 54, column: 9, offset: 2625 });
    expect(launcher?.evidence_id).toBe(
      "ev_ef31f6f4e3ae830acd2772f4b74e9d0a394994e3a8558c5f3fb0f8ac6a3f88dd",
    );
  });

  it("accepts a string authority and normalizes missing fields", () => {
    const outcome = outcomeFor(
      {
        evidence_id: "ev_synthetic",
        normalized_result: {
          items: [
            {
              kind: "provider",
              name: "com.example.Provider",
              authorities: "com.example.data",
              exported: false,
              intent_filter_count: 0,
            },
          ],
          source_status: "partial",
          source_components: 9,
        },
      },
      "inspect_analysis_view",
    );
    const page = componentsFromEvidence(parseEvidence(outcome));
    expect(page.components).toHaveLength(1);
    expect(page.components[0]?.authorities).toEqual(["com.example.data"]);
    expect(page.components[0]?.exported).toBe(false);
    expect(page.status).toBe("partial");
    expect(page.total).toBe(9);
  });

  it("returns an explicit unknown page when no normalized result exists", () => {
    const page = componentsFromEvidence({
      evidence: {},
      normalized: null,
      evidenceId: "ev_x",
      retainedEvidenceId: "ev_x",
      targetSha256: null,
      limitations: [],
      locations: [],
      providerId: null,
      operation: null,
      confidence: null,
      authority: null,
      summary: null,
    });
    expect(page.status).toBe("unknown");
    expect(page.components).toEqual([]);
    expect(page.note).toMatch(/No normalized view/u);
  });
});

describe("class inspection", () => {
  it("reads a real class summary and falls back to overloaded method names", () => {
    const inspection = classInspection(parsed("class-summary.json"));
    expect(inspection).not.toBeNull();
    expect(inspection?.class_name).toBe("io.appium.android.apis.ApiDemos");
    expect(inspection?.method_count).toBe(8);
    expect(inspection?.methods).toEqual([]);
    expect(inspection?.retained_evidence_id).toMatch(/^ev_/u);
  });

  it("reads the real methods analysis view (view.facet, not top-level facet)", () => {
    const inspection = classInspection(parsed("class-methods-view.json"));
    expect(inspection).not.toBeNull();
    expect(inspection?.class_name).toMatch(/ApiDemos/u);
    expect(inspection?.methods).toHaveLength(8);
    expect(inspection?.methods[0]).toMatchObject({
      name: "<clinit>",
      reported_signature: "<clinit>(): void",
      overload_index: 0,
      is_constructor: false,
      dex_descriptor: "()V",
    });
    const onCreate = inspection?.methods.find((method) => method.name === "onCreate");
    expect(onCreate?.is_constructor).toBe(false);
    expect(onCreate?.dex_descriptor).toBe("(Landroid/os/Bundle;)V");
  });

  it("uses the expected class name when a view omits it", () => {
    const outcome = outcomeFor(
      {
        evidence_id: "ev_synthetic",
        normalized_result: {
          kind: "android-class",
          view: { facet: "methods" },
          items: [{ name: "run", reported_signature: "run(): void" }],
        },
      },
      "inspect_analysis_view",
    );
    const inspection = classInspection(parseEvidence(outcome), "com.example.Runner");
    expect(inspection?.class_name).toBe("com.example.Runner");
    expect(inspection?.methods[0]?.name).toBe("run");
  });
});

describe("method inspection", () => {
  it("parses a real decompiled method and bounds source text", () => {
    const method = methodInspection(parsed("method-summary.json"));
    expect(method).not.toBeNull();
    expect(method?.class_name).toBe("io.appium.android.apis.ApiDemos");
    expect(method?.method_name).toBe("onCreate");
    expect(method?.overload_index).toBe(0);
    expect(method?.reported_signature).toBe("onCreate(android.os.Bundle): void");
    expect(method?.representation).toBe("java");
    expect(method?.body_status).toBe("available");
    expect(method?.source_excerpt).toContain("setListAdapter");
    expect(method?.source_excerpt.length).toBeLessThanOrEqual(6_000);
  });
});

describe("class search", () => {
  it("parses real case-sensitive matches and coverage", () => {
    const facts = classSearchFacts(parsed("class-search.json"));
    expect(facts).not.toBeNull();
    expect(facts?.query).toBe("ApiDemos");
    expect(facts?.matches).toEqual([
      "io.appium.android.apis.ApiDemos",
      "io.appium.android.apis.ApiDemosApplication",
    ]);
    expect(facts?.total_classes).toBe(2876);
    expect(facts?.next_offset).toBeNull();
    expect(facts?.coverage).toBe("complete");
  });

  it("returns null when the payload is not a class search", () => {
    expect(classSearchFacts(parsed("package-summary.json"))).toBeNull();
  });
});

describe("reference tracing", () => {
  it("parses the real zero-reference summary", () => {
    const trace = referenceTrace(parsed("trace-summary.json"));
    expect(trace).not.toBeNull();
    expect(trace?.class_name).toBe("io.appium.android.apis.ApiDemos");
    expect(trace?.method_name).toBe("onCreate");
    expect(trace?.total).toBe(0);
    expect(trace?.references).toEqual([]);
  });

  it("parses the real references view using target metadata", () => {
    const trace = referenceTrace(
      parsed("trace-references-view.json"),
      "io.appium.android.apis.ApiDemos",
    );
    expect(trace).not.toBeNull();
    expect(trace?.class_name).toBe("io.appium.android.apis.ApiDemos");
    expect(trace?.method_name).toBeNull();
    expect(trace?.total).toBe(3);
    expect(trace?.references).toHaveLength(3);
    expect(trace?.references[0]).toMatchObject({
      name: "IncomingMessage",
      reported_full_name: "io.appium.android.apis.app.IncomingMessage",
      kind: "class",
      containing_class: "?",
    });
    expect(trace?.retained_evidence_id).toMatch(/^ev_/u);
  });
});

describe("signature, resources and native facts", () => {
  it("parses the real signing-block structure without claiming verification", () => {
    const facts = signatureFacts(parsed("signature-summary.json"));
    expect(facts).not.toBeNull();
    expect(facts?.signer_count).toBe(1);
    expect(facts?.schemes.v2).toMatchObject({ present: true, signers: 1 });
    expect(facts?.signer_certificate_sha256).toEqual([
      "73c9524ffc862b22e62c1208425830c0973b9a98636c8422b1a7671cdee28fde",
    ]);
    expect(facts?.verified).toBe(false);
  });

  it("parses real Apktool resource coverage and sample extraction fallbacks", () => {
    const facts = resourceFacts(parsed("resources-summary.json"));
    expect(facts).not.toBeNull();
    expect(facts?.status).toBe("partial");
    expect(facts?.table_count).toBe(1);
    expect(facts?.string_count).toBe(967);
    expect(facts?.locales.length).toBeGreaterThan(50);
    expect(facts?.sample_strings).toEqual([]);

    const synthetic = parseEvidence(
      outcomeFor(
        {
          evidence_id: "ev_resources",
          normalized_result: {
            summary: {
              coverage: "partial",
              locales: ["en"],
              primary_strings: {
                returned_count: 1,
                items: [{ name: "app_name", value: "Example", locale: "en" }],
              },
              string_tables: [{ total_count: 4 }],
            },
          },
        },
        "decode_android_resources",
      ),
    );
    const withSamples = resourceFacts(synthetic);
    expect(withSamples?.sample_strings).toEqual([
      { name: "app_name", value: "Example", locale: "en" },
    ]);
    expect(withSamples?.string_count).toBe(4);
  });

  it("parses the real JNI summary", () => {
    const facts = nativeFacts(parsed("jni-summary.json"));
    expect(facts).not.toBeNull();
    expect(facts?.declarations).toBe(0);
    expect(facts?.libraries).toBe(0);
    expect(facts?.library_names).toEqual([]);
    expect(facts?.evidence_ids[0]).toMatch(/^ev_/u);
  });

  it("returns null for a package summary without native facts or flutter", () => {
    expect(nativeFacts(parsed("package-summary.json"))).toBeNull();
    expect(flutterFacts(parsed("package-summary.json"))).toBeNull();
  });
});

describe("android graph projection", () => {
  it("projects the real artifact inventory", () => {
    const projection = androidGraphProjection(parsed("android-graph.json"));
    expect(projection).not.toBeNull();
    expect(projection?.dexEntries).toContain("classes.dex");
    expect(projection?.dexEntries.length).toBe(13);
    expect(projection?.resourceEntries).toEqual(["resources.arsc"]);
    expect(projection?.nativeLibraries).toEqual([]);
    expect(projection?.runtimeFamilies).toEqual(["dalvik-art"]);
    expect(projection?.bridgeCandidates).toBe(0);
    expect(projection?.evidenceId).toMatch(/^ev_/u);
  });

  it("rejects non-APK projections", () => {
    expect(androidGraphProjection(parsed("inventory-summary.json"))).toBeNull();
    const nonApk = parseEvidence(
      outcomeFor(
        {
          evidence_id: "ev_zip",
          normalized_result: { root_format: "zip", components: {} },
        },
        "project_android_application_graph",
      ),
    );
    expect(androidGraphProjection(nonApk)).toBeNull();
  });
});

describe("outcome error mapping", () => {
  it("maps provider capability failures to REA_PROVIDER_UNAVAILABLE", () => {
    const error = outcomeError(
      {
        tool: "inspect_android_package",
        ok: false,
        is_error: true,
        duration_ms: 3,
        evidence: null,
        text: "",
        error: {
          code: "capability_unavailable",
          message: "JADX is not configured.",
          retryable: false,
          remediation: "Set REA_JADX_MCP_JAR.",
        },
      },
      true,
    );
    expect(error.code).toBe("REA_PROVIDER_UNAVAILABLE");
    expect(error.remediation?.action).toBe("Set REA_JADX_MCP_JAR.");
    expect(error.details.upstream_code).toBe("capability_unavailable");
  });

  it("maps required invalid requests to APK_INPUT_REJECTED and optional ones to redacted partial", () => {
    const base: ReaCallOutcome = {
      tool: "inspect_android_package",
      ok: false,
      is_error: true,
      duration_ms: 1,
      evidence: null,
      text: "",
      error: { code: "invalid_request", message: "APK is not a zip." },
    };
    expect(outcomeError(base, true).code).toBe("APK_INPUT_REJECTED");
    expect(outcomeError({ ...base, tool: "decode_android_resources" }, false).code).toBe(
      "REA_ANALYSIS_FAILED",
    );
    const unknown = outcomeError(
      {
        ...base,
        tool: "decode_android_resources",
        error: { code: "timeout", message: "timed out", retryable: true },
      },
      false,
    );
    expect(unknown.code).toBe("REA_ANALYSIS_PARTIAL");
    expect(unknown.retryable).toBe(true);
  });

  it("serializes object remediation without dropping it", () => {
    const error = outcomeError(
      {
        tool: "x",
        ok: false,
        is_error: true,
        duration_ms: 1,
        evidence: null,
        text: "",
        error: {
          code: "unknown",
          message: "failed",
          remediation: { action: "Retry with a narrower view." },
        },
      },
      false,
    );
    expect(error.remediation?.action).toBe("Retry with a narrower view.");
    expect(diagnosticFromError(error, "x")).toMatchObject({
      code: "REA_ANALYSIS_PARTIAL",
      tool: "x",
      remediation: "Retry with a narrower view.",
    });
  });

  it("preserves bounded upstream diagnostic details while dropping captured output", () => {
    const error = new ReaderError(
      "REA_ANALYSIS_PARTIAL",
      "provider failed",
      {
        details: {
          upstream_details: {
            diagnostics: { reason: "ZIP source identity changed: /tmp/target.apk" },
            captured_output: { stderr: "x".repeat(20_000) },
          },
        },
        remediation: "Inspect upstream diagnostics.",
      },
    );
    const diagnostic = diagnosticFromError(error, "inspect_android_jni_bindings");
    expect(diagnostic.details).toMatchObject({
      upstream_details: {
        diagnostics: { reason: "ZIP source identity changed: /tmp/target.apk" },
      },
    });
    expect(JSON.stringify(diagnostic)).not.toContain("captured_output");
    expect(JSON.stringify(diagnostic).length).toBeLessThan(10_000);
  });
});

describe("sourceSnippetHasUrl", () => {
  it("extracts bounded http(s) literals and trims punctuation", () => {
    expect(
      sourceSnippetHasUrl(
        'String url = "https://example.com/api/v1?q=1"; see http://localhost:8080/x.',
      ),
    ).toEqual(["https://example.com/api/v1?q=1", "http://localhost:8080/x"]);
    expect(sourceSnippetHasUrl("no urls here")).toEqual([]);
  });
});
