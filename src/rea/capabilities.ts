import { ReaderError } from "../errors.js";
import { TESTED_REA_COMMIT, TESTED_REA_VERSION, type ReaCatalog, type ReaMcpClient } from "./client.js";
import { sha256Json } from "../util/hash.js";
import { isRecord } from "../util/text.js";

export interface RequiredToolContract {
  readonly name: string;
  readonly required_properties: readonly string[];
  readonly string_properties: readonly string[];
  readonly purpose: string;
}

export const REQUIRED_TOOLS: readonly RequiredToolContract[] = [
  {
    name: "inspect_android_package",
    required_properties: ["path"],
    string_properties: ["path"],
    purpose: "Package, SDK, permission, manifest and component baseline",
  },
  {
    name: "search_android_classes",
    required_properties: ["path", "query"],
    string_properties: ["path", "query"],
    purpose: "Case-sensitive class-name discovery",
  },
  {
    name: "inspect_android_class",
    required_properties: ["path", "class_name"],
    string_properties: ["path", "class_name"],
    purpose: "Class methods, fields and descriptors",
  },
  {
    name: "inspect_android_method",
    required_properties: ["path", "class_name", "method_name"],
    string_properties: ["path", "class_name", "method_name"],
    purpose: "Selected method decompilation",
  },
  {
    name: "trace_android_references",
    required_properties: ["path", "class_name"],
    string_properties: ["path", "class_name"],
    purpose: "Incoming static reference tracing",
  },
];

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

export const OPTIONAL_GROUPS: readonly OptionalCapabilityGroup[] = [
  {
    id: "analysis_view",
    tools: ["inspect_analysis_view"],
    purpose: "Page retained upstream Evidence without reloading the APK",
    requires_provider: false,
  },
  {
    id: "resources",
    tools: ["decode_android_resources", "inspect_apktool_client"],
    purpose: "Apktool resource tables and localized strings",
    requires_provider: true,
  },
  {
    id: "signature",
    tools: ["inspect_apk_signature"],
    purpose: "Static APK signing-block inspection (no signature verification)",
    requires_provider: false,
  },
  {
    id: "native_jni",
    tools: ["inspect_android_jni_bindings"],
    purpose: "JNI declarations, native libraries and candidate bindings",
    requires_provider: true,
  },
  {
    id: "flutter",
    tools: ["identify_flutter_build"],
    purpose: "Flutter build identification",
    requires_provider: false,
  },
  {
    id: "artifact_inventory",
    tools: ["inspect_artifact"],
    purpose: "APK container inventory and native entry facts",
    requires_provider: false,
  },
  {
    id: "android_graph",
    tools: ["project_android_application_graph"],
    purpose: "REA Android application graph projection",
    requires_provider: false,
  },
  {
    id: "adb",
    tools: ["inspect_adb_client", "list_adb_devices", "inspect_adb_device"],
    purpose: "Optional device/runtime workflows (never used by the reader)",
    requires_provider: true,
  },
  {
    id: "frida",
    tools: ["list_frida_devices", "start_frida_session", "instrument_with_frida"],
    purpose: "Optional instrumentation workflows (never used by the reader)",
    requires_provider: true,
  },
  {
    id: "jeb",
    tools: ["inspect_jeb_client", "open_jeb_project"],
    purpose: "Optional commercial JEB workflows (never used by the reader)",
    requires_provider: true,
  },
];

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

function parseMajor(version: string): number | null {
  const match = /^(\d+)\./u.exec(version);
  if (match?.[1] === undefined) return null;
  const major = Number.parseInt(match[1], 10);
  return Number.isFinite(major) ? major : null;
}

function checkToolSchema(
  tool: unknown,
  contract: RequiredToolContract,
): string[] {
  if (!isRecord(tool)) return [`${contract.name}: tool entry is not an object`];
  const schema = tool.inputSchema;
  if (!isRecord(schema) || schema.type !== "object") {
    return [`${contract.name}: inputSchema is not an object schema`];
  }
  const properties = isRecord(schema.properties) ? schema.properties : null;
  if (properties === null) return [`${contract.name}: inputSchema.properties is missing`];
  const issues: string[] = [];
  for (const property of contract.required_properties) {
    if (!(property in properties)) {
      issues.push(`${contract.name}: required input property ${property} is missing`);
    }
  }
  for (const property of contract.string_properties) {
    const definition = properties[property];
    if (isRecord(definition) && definition.type !== undefined && definition.type !== "string") {
      issues.push(`${contract.name}: input property ${property} is not a string`);
    }
  }
  return issues;
}

export function buildCompatibilityReport(catalog: ReaCatalog): CompatibilityReport {
  const byName = new Map(catalog.tools.map((tool) => [tool.name, tool]));
  const required = REQUIRED_TOOLS.map((contract): CapabilityStatus => {
    const tool = byName.get(contract.name);
    const issues = tool === undefined ? [`${contract.name}: tool is missing`] : checkToolSchema(tool, contract);
    return {
      name: contract.name,
      present: tool !== undefined,
      purpose: contract.purpose,
      schema_ok: issues.length === 0,
      issues,
    };
  });
  const missingRequired = required.filter((item) => !item.present).map((item) => item.name);
  const schemaIssues = required.flatMap((item) => item.issues ?? []);
  const warnings: string[] = [];
  const major = parseMajor(catalog.server.version);
  let status: CompatibilityReport["status"] = "compatible";
  if (major === null) {
    status = "unknown";
    warnings.push(
      `REA reported unparsable server version ${JSON.stringify(catalog.server.version)}; runtime schemas govern.`,
    );
  } else if (major < 6) {
    status = "unsupported";
    warnings.push(
      `REA ${catalog.server.version} is older than the supported Android tool family (tested ${TESTED_REA_VERSION}).`,
    );
  } else if (major > 7) {
    status = "compatible-with-warnings";
    warnings.push(
      `REA ${catalog.server.version} is newer than the tested ${TESTED_REA_VERSION} line; required tool schemas were checked at runtime.`,
    );
  } else if (major === 6) {
    status = "compatible-with-warnings";
    warnings.push(
      `REA ${catalog.server.version} is an older line than the tested ${TESTED_REA_VERSION}; optional behavior may differ.`,
    );
  }
  if (missingRequired.length > 0 || schemaIssues.length > 0) {
    status = "unsupported";
  }
  const optional = OPTIONAL_GROUPS.map((group) => {
    const present = group.tools.every((name) => byName.has(name));
    const missing = group.tools.filter((name) => !byName.has(name));
    return {
      id: group.id,
      name: group.id,
      present,
      purpose: group.purpose,
      requires_provider: group.requires_provider,
      schema_ok: present,
      issues:
        missing.length === 0
          ? []
          : [`missing tools: ${missing.join(", ")}`],
    };
  });
  return {
    status,
    tested_version: TESTED_REA_VERSION,
    tested_commit: TESTED_REA_COMMIT,
    discovered_version: catalog.server.version,
    major,
    warnings,
    required,
    optional,
    missing_required: missingRequired,
    schema_issues: schemaIssues,
    tool_count: catalog.tool_count,
    catalog_fingerprint: sha256Json(
      [...catalog.tools]
        .map((tool) => [tool.name, tool.inputSchema] as const)
        .sort(([left], [right]) => left.localeCompare(right)),
    ),
    schema_fingerprints: (() => {
      const names = [...new Set([
        ...REQUIRED_TOOLS.map((tool) => tool.name),
        ...OPTIONAL_GROUPS.flatMap((group) => group.tools),
      ])];
      const fingerprints: Record<string, string> = {};
      for (const name of names) {
        const fingerprint = catalog.schema_fingerprints[name];
        if (fingerprint !== undefined) fingerprints[name] = fingerprint;
      }
      return fingerprints;
    })(),
  };
}

export function assertCompatible(report: CompatibilityReport): void {
  if (report.status === "unsupported") {
    if (report.missing_required.length > 0) {
      throw new ReaderError(
        "REA_REQUIRED_TOOL_MISSING",
        `The connected REA server is missing required Android tools: ${report.missing_required.join(", ")}.`,
        {
          details: { missing: report.missing_required, report },
          remediation:
            "Connect to a REA release that exposes the Android analysis family, or upgrade REA to the tested version.",
        },
      );
    }
    if (report.schema_issues.length > 0) {
      throw new ReaderError(
        "REA_TOOL_SCHEMA_CHANGED",
        `The connected REA server exposes incompatible Android tool schemas: ${report.schema_issues.join("; ")}.`,
        {
          details: { issues: report.schema_issues, report },
          remediation:
            "Use the tested REA release or update the reader compatibility layer for the new contract.",
        },
      );
    }
    throw new ReaderError(
      "REA_VERSION_UNSUPPORTED",
      `REA ${report.discovered_version ?? "unknown"} is not supported by this reader.`,
      {
        details: { report },
        remediation: `Use REA ${TESTED_REA_VERSION} or a compatible newer release.`,
      },
    );
  }
}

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

export async function inspectCapabilities(
  client: ReaMcpClient,
  options: { probeApktool?: boolean; signal?: AbortSignal } = {},
): Promise<CapabilityCheckResult> {
  const catalog = await client.ensureConnected();
  const compatibility = buildCompatibilityReport(catalog);
  const providers: ProviderReadiness[] = [];
  const diagnostics: string[] = [];

  const has = (name: string): boolean => catalog.tools.some((tool) => tool.name === name);
  const readerEnv = client.config.reaEnv;

  const jadxConfigured = (readerEnv.REA_JADX_MCP_JAR ?? process.env.REA_JADX_MCP_JAR ?? "").trim();
  if (jadxConfigured.length > 0) {
    providers.push({
      id: "jadx",
      status: "configured-unverified",
      detail:
        "REA_JADX_MCP_JAR is set in the reader environment; no APK was opened to probe JADX.",
    });
  } else {
    providers.push({
      id: "jadx",
      status: "not-detected",
      detail:
        "REA_JADX_MCP_JAR is not visible to the reader process. Android package/class analysis will report capability_unavailable until REA receives it.",
      remediation:
        "Download the pinned jadx-headless-mcp 0.8.0 JAR, verify its SHA-256, and set REA_JADX_MCP_JAR in the environment that launches this server.",
    });
  }

  if (options.probeApktool !== false && has("inspect_apktool_client")) {
    try {
      const outcome = await client.callTool(
        "inspect_apktool_client",
        {},
        { signal: options.signal, timeoutMs: 30_000 },
      );
      if (outcome.ok) {
        const evidence = outcome.evidence;
        const normalized = isRecord(evidence) ? evidence.normalized_result : null;
        providers.push({
          id: "apktool",
          status: "ready",
          detail: "REA resolved and versioned the caller-selected Apktool launcher.",
          evidence_id:
            isRecord(evidence) && typeof evidence.evidence_id === "string"
              ? evidence.evidence_id
              : undefined,
        });
        if (isRecord(normalized)) {
          diagnostics.push(`apktool probe: ${JSON.stringify(normalized).slice(0, 600)}`);
        }
      } else {
        providers.push({
          id: "apktool",
          status: "unavailable",
          detail: outcome.error?.message ?? "Apktool readiness probe failed.",
          remediation:
            outcome.error?.remediation !== undefined
              ? JSON.stringify(outcome.error.remediation)
              : "Set REA_APKTOOL_COMMAND to an absolute Apktool launcher.",
        });
      }
    } catch (error) {
      diagnostics.push(`apktool probe failed: ${error instanceof Error ? error.message : String(error)}`);
      providers.push({
        id: "apktool",
        status: "unavailable",
        detail: "Apktool readiness probe could not complete.",
      });
    }
  } else {
    providers.push({
      id: "apktool",
      status: has("inspect_apktool_client") ? "configured-unverified" : "not-detected",
      detail: has("inspect_apktool_client")
        ? "Apktool probe was not requested."
        : "The connected REA server does not expose inspect_apktool_client.",
    });
  }

  providers.push({
    id: "flutter",
    status: has("identify_flutter_build") ? "ready" : "not-detected",
    detail: has("identify_flutter_build")
      ? "Flutter identification is available and requires no external provider."
      : "The connected REA server does not expose identify_flutter_build.",
  });
  providers.push({
    id: "signature",
    status: has("inspect_apk_signature") ? "ready" : "not-detected",
    detail: has("inspect_apk_signature")
      ? "Static APK signing-block inspection is available; it does not verify signatures."
      : "The connected REA server does not expose inspect_apk_signature.",
  });
  providers.push({
    id: "native_jni",
    status: has("inspect_android_jni_bindings")
      ? jadxConfigured.length > 0
        ? "configured-unverified"
        : "not-detected"
      : "not-detected",
    detail: has("inspect_android_jni_bindings")
      ? "JNI binding analysis is exposed; it shares the caller-supplied JADX engine."
      : "The connected REA server does not expose inspect_android_jni_bindings.",
  });
  providers.push({
    id: "adb",
    status: has("inspect_adb_client") ? "configured-unverified" : "not-detected",
    detail: has("inspect_adb_client")
      ? "ADB tools are exposed but the reader never invokes device-mutating tools."
      : "The connected REA server does not expose ADB tools.",
  });
  providers.push({
    id: "frida",
    status: has("start_frida_session") ? "configured-unverified" : "not-detected",
    detail: has("start_frida_session")
      ? "Frida tools are exposed but the reader never instruments a process."
      : "The connected REA server does not expose Frida tools.",
  });
  providers.push({
    id: "jeb",
    status: has("inspect_jeb_client") ? "configured-unverified" : "not-detected",
    detail: has("inspect_jeb_client")
      ? "JEB integration is exposed but the reader never opens a JEB project."
      : "The connected REA server does not expose JEB tools.",
  });

  return {
    connected: true,
    server: catalog.server,
    tool_count: catalog.tool_count,
    compatibility,
    providers,
    dynamic_tools_note:
      "The reader performs static analysis only. ADB, Frida, JEB and installation tools remain available only through direct REA calls in the combined server and are never auto-invoked.",
    diagnostics,
  };
}
