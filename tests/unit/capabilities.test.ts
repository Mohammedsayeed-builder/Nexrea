import { describe, expect, it } from "vitest";
import type { Tool } from "@modelcontextprotocol/sdk/types.js";
import {
  REQUIRED_TOOLS,
  assertCompatible,
  buildCompatibilityReport,
} from "../../src/rea/capabilities.js";
import type { ReaCatalog } from "../../src/rea/client.js";
import { ReaderError } from "../../src/errors.js";

const tool = (name: string, properties: Record<string, { type: string }>): Tool => ({
  name,
  description: `${name} description`,
  inputSchema: {
    type: "object",
    properties,
    required: Object.keys(properties),
  },
});

const requiredTools = (): Tool[] =>
  REQUIRED_TOOLS.map((contract) =>
    tool(
      contract.name,
      Object.fromEntries(
        contract.required_properties.map((property) => [property, { type: "string" }]),
      ),
    ),
  );

const optionalTools = (): Tool[] => [
  tool("inspect_analysis_view", { source: { type: "object" } }),
  tool("decode_android_resources", { path: { type: "string" } }),
  tool("inspect_apktool_client", {}),
  tool("inspect_apk_signature", { path: { type: "string" } }),
  tool("inspect_android_jni_bindings", { path: { type: "string" } }),
  tool("identify_flutter_build", { path: { type: "string" } }),
  tool("inspect_artifact", { path: { type: "string" } }),
  tool("project_android_application_graph", { path: { type: "string" } }),
  tool("inspect_adb_client", {}),
  tool("list_adb_devices", {}),
  tool("inspect_adb_device", {}),
  tool("list_frida_devices", {}),
  tool("start_frida_session", {}),
  tool("instrument_with_frida", {}),
  tool("inspect_jeb_client", {}),
  tool("open_jeb_project", {}),
];

const catalog = (options: {
  version?: string;
  tools?: Tool[];
  extra?: Tool[];
  fingerprints?: Record<string, string>;
} = {}): ReaCatalog => {
  const tools = options.tools ?? [...requiredTools(), ...optionalTools(), ...(options.extra ?? [])];
  return {
    server: { name: "rea", version: options.version ?? "7.1.0" },
    tools,
    tool_count: tools.length,
    schema_fingerprints: options.fingerprints ?? {},
  };
};

describe("buildCompatibilityReport", () => {
  it("reports the tested REA 7.x contract as compatible", () => {
    const report = buildCompatibilityReport(
      catalog({
        extra: [tool("unrelated_tool", { x: { type: "string" } })],
        fingerprints: {
          inspect_android_package: "fp-package",
          unrelated_tool: "fp-unrelated",
        },
      }),
    );
    expect(report.status).toBe("compatible");
    expect(report.discovered_version).toBe("7.1.0");
    expect(report.major).toBe(7);
    expect(report.tool_count).toBe(22);
    expect(report.missing_required).toEqual([]);
    expect(report.schema_issues).toEqual([]);
    expect(report.required.every((item) => item.present && item.schema_ok)).toBe(true);
    expect(report.optional.every((item) => item.present && item.schema_ok)).toBe(true);
    expect(report.catalog_fingerprint).toMatch(/^[0-9a-f]{64}$/u);
    // Only required/optional contract schemas are exposed, not all 285 tools.
    expect(report.schema_fingerprints).toEqual({
      inspect_android_package: "fp-package",
    });
  });

  it("fails closed on missing required tools", () => {
    const tools = requiredTools().filter((item) => item.name !== "inspect_android_class");
    const report = buildCompatibilityReport(catalog({ tools }));
    expect(report.status).toBe("unsupported");
    expect(report.missing_required).toEqual(["inspect_android_class"]);
    expect(() => assertCompatible(report)).toThrowError(ReaderError);
    try {
      assertCompatible(report);
    } catch (error) {
      expect((error as ReaderError).code).toBe("REA_REQUIRED_TOOL_MISSING");
    }
  });

  it("fails closed on changed required input schemas", () => {
    const tools = requiredTools().map((item) =>
      item.name === "inspect_android_method"
        ? tool("inspect_android_method", { path: { type: "number" } })
        : item,
    );
    const report = buildCompatibilityReport(catalog({ tools }));
    expect(report.status).toBe("unsupported");
    expect(report.schema_issues.join(" ")).toMatch(/inspect_android_method/u);
    try {
      assertCompatible(report);
    } catch (error) {
      expect((error as ReaderError).code).toBe("REA_TOOL_SCHEMA_CHANGED");
    }
  });

  it("warns on newer, older and unparsable REA versions", () => {
    const newer = buildCompatibilityReport(catalog({ version: "8.0.0" }));
    expect(newer.status).toBe("compatible-with-warnings");
    expect(newer.warnings.join(" ")).toMatch(/newer than the tested/u);

    const older = buildCompatibilityReport(catalog({ version: "6.5.0" }));
    expect(older.status).toBe("compatible-with-warnings");
    expect(older.warnings.join(" ")).toMatch(/older line/u);

    const ancient = buildCompatibilityReport(catalog({ version: "5.0.0" }));
    expect(ancient.status).toBe("unsupported");
    try {
      assertCompatible(ancient);
    } catch (error) {
      expect((error as ReaderError).code).toBe("REA_VERSION_UNSUPPORTED");
    }

    const unknown = buildCompatibilityReport(catalog({ version: "release-candidate" }));
    expect(unknown.status).toBe("unknown");
    expect(unknown.major).toBeNull();
    expect(unknown.warnings.join(" ")).toMatch(/unparsable/u);
  });

  it("marks optional groups missing without failing compatibility", () => {
    const tools = requiredTools();
    const report = buildCompatibilityReport(catalog({ tools }));
    expect(report.status).toBe("compatible");
    expect(report.optional.find((item) => item.id === "resources")?.present).toBe(false);
    expect(report.optional.find((item) => item.id === "analysis_view")?.issues.join(" ")).toMatch(
      /inspect_analysis_view/u,
    );
  });
});
