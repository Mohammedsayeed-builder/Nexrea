import { describe, expect, it } from "vitest";
import {
  analysisIdSchema,
  analyzeInput,
  componentsInput,
  findingsInput,
  graphInput,
  reportInput,
  searchInput,
  traceWorkflowInput,
} from "../../src/tools/schemas.js";

describe("reader input schemas", () => {
  it("applies analyze defaults without accepting unknown keys", () => {
    const parsed = analyzeInput.parse({ path: "/tmp/example.apk" });
    expect(parsed.profile).toBe("quick");
    expect(parsed.max_components).toBeUndefined();
    expect(() =>
      analyzeInput.parse({ path: "/tmp/example.apk", include_everything: true }),
    ).toThrowError(/unrecognized key/iu);
  });

  it("bounds page sizes, offsets and feature budgets", () => {
    expect(() => componentsInput.parse({ analysis_id: "reaforge_" + "0".repeat(32), limit: 201 })).toThrowError();
    expect(() => componentsInput.parse({ analysis_id: "reaforge_" + "0".repeat(32), offset: -1 })).toThrowError();
    expect(() => analyzeInput.parse({ path: "/x.apk", max_inspected_classes: 26 })).toThrowError();
    expect(() =>
      traceWorkflowInput.parse({
        analysis_id: "reaforge_" + "0".repeat(32),
        target_class: "x",
        max_depth: 5,
      }),
    ).toThrowError();
  });

  it("enforces analysis ids and report formats", () => {
    expect(analysisIdSchema.safeParse("reaforge_" + "a".repeat(32)).success).toBe(true);
    expect(analysisIdSchema.safeParse("reaforge_short").success).toBe(false);
    expect(reportInput.parse({ analysis_id: "reaforge_" + "a".repeat(32) })).toEqual({
      analysis_id: "reaforge_" + "a".repeat(32),
      format: "summary",
      write: true,
    });
    expect(() =>
      reportInput.parse({ analysis_id: "reaforge_" + "a".repeat(32), format: "html" }),
    ).toThrowError();
  });

  it("defaults page limits deterministically", () => {
    const id = "reaforge_" + "b".repeat(32);
    expect(componentsInput.parse({ analysis_id: id })).toMatchObject({ offset: 0, limit: 25 });
    expect(findingsInput.parse({ analysis_id: id })).toMatchObject({ offset: 0, limit: 10 });
    expect(searchInput.parse({ analysis_id: id, query: "Login" })).toMatchObject({
      offset: 0,
      limit: 25,
    });
    expect(graphInput.parse({ analysis_id: id })).toMatchObject({
      offset: 0,
      limit: 25,
      edge_offset: 0,
      edge_limit: 50,
    });
  });

  it("rejects empty or non-string search queries", () => {
    const id = "reaforge_" + "c".repeat(32);
    expect(() => searchInput.parse({ analysis_id: id, query: "" })).toThrowError();
    expect(() => searchInput.parse({ analysis_id: id, query: 42 })).toThrowError();
  });
});
