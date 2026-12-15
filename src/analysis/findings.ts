import { stableId } from "../util/hash.js";
import type {
  ComponentRecord,
  Finding,
  FlutterFacts,
  NativeFacts,
  PackageFacts,
  ReaderObservation,
  ResourceFacts,
  SignatureFacts,
} from "./types.js";

const SENSITIVE_PERMISSIONS = new Set([
  "android.permission.READ_CONTACTS",
  "android.permission.WRITE_CONTACTS",
  "android.permission.READ_CALL_LOG",
  "android.permission.WRITE_CALL_LOG",
  "android.permission.PROCESS_OUTGOING_CALLS",
  "android.permission.READ_SMS",
  "android.permission.SEND_SMS",
  "android.permission.RECEIVE_SMS",
  "android.permission.RECEIVE_MMS",
  "android.permission.CAMERA",
  "android.permission.RECORD_AUDIO",
  "android.permission.ACCESS_FINE_LOCATION",
  "android.permission.ACCESS_COARSE_LOCATION",
  "android.permission.ACCESS_BACKGROUND_LOCATION",
  "android.permission.READ_EXTERNAL_STORAGE",
  "android.permission.WRITE_EXTERNAL_STORAGE",
  "android.permission.MANAGE_EXTERNAL_STORAGE",
  "android.permission.READ_MEDIA_IMAGES",
  "android.permission.READ_MEDIA_VIDEO",
  "android.permission.READ_MEDIA_AUDIO",
  "android.permission.READ_PHONE_STATE",
  "android.permission.CALL_PHONE",
  "android.permission.ANSWER_PHONE_CALLS",
  "android.permission.READ_CALENDAR",
  "android.permission.WRITE_CALENDAR",
  "android.permission.BODY_SENSORS",
  "android.permission.ACTIVITY_RECOGNITION",
  "android.permission.BLUETOOTH_CONNECT",
  "android.permission.BLUETOOTH_SCAN",
  "android.permission.NEARBY_WIFI_DEVICES",
  "android.permission.POST_NOTIFICATIONS",
  "android.permission.SYSTEM_ALERT_WINDOW",
  "android.permission.REQUEST_INSTALL_PACKAGES",
  "android.permission.QUERY_ALL_PACKAGES",
]);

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

const componentEvidence = (components: readonly ComponentRecord[], max = 12): string[] => [
  ...new Set(
    components
      .map((component) => component.evidence_id)
      .filter((id): id is string => id !== null),
  ),
].slice(0, max);

const isEffectivelyExported = (component: ComponentRecord): boolean =>
  component.exported === true ||
  (component.exported === null && component.exported_default === true);

export function buildFindings(input: FindingInput): FindingBundle {
  const findings: Finding[] = [];
  const observations: ReaderObservation[] = [];
  const limitations: string[] = [];
  const unknowns: string[] = [];
  const next: string[] = [];

  const packageEvidence = input.packageFacts?.evidence_id
    ? [input.packageFacts.evidence_id]
    : [];
  const observed = (
    kind: ReaderObservation["kind"],
    statement: string,
    confidence: ReaderObservation["confidence"],
    evidence: readonly string[],
    reasoning: string,
    notes: readonly string[] = [],
  ): void => {
    const refs = [...new Set(evidence)].slice(0, 20);
    observations.push({
      observation_id: stableId("apo", { kind, statement, refs }),
      kind,
      statement,
      confidence,
      evidence_refs: refs,
      reasoning_summary: reasoning,
      limitations: notes,
    });
  };

  const pkg = input.packageFacts;
  if (pkg !== null) {
    observed(
      "fact",
      `Package ${pkg.package_name ?? "(unknown)"} version ${pkg.version_name ?? "(unknown)"} (code ${pkg.version_code ?? "unknown"}), minSdk ${pkg.min_sdk ?? "unknown"}, targetSdk ${pkg.target_sdk ?? "unknown"}.`,
      "high",
      packageEvidence,
      "Read from the retained JADX-backed manifest/package projection.",
      ["Manifest facts are static declarations and do not establish runtime behavior."],
    );
    if (pkg.component_counts !== null) {
      const counts = Object.entries(pkg.component_counts)
        .map(([kind, count]) => `${count} ${kind}`)
        .join(", ");
      observed(
        "fact",
        `Manifest component inventory: ${counts}.`,
        "high",
        packageEvidence,
        "Projected from the decoded AndroidManifest.xml component declarations.",
        ["Counts are declarations; runtime enablement and instantiation are not observed."],
      );
    }
    if (pkg.class_count !== null) {
      observed(
        "fact",
        `The decompiler reports ${pkg.class_count} top-level classes and ${pkg.resource_count ?? "unknown"} resources.`,
        "high",
        packageEvidence,
        "Reported by the JADX-backed package analysis.",
        ["Class and resource counts do not prove which code or resources are reachable at runtime."],
      );
    }
  }

  const exported = input.components.filter(isEffectivelyExported);
  const exportedWithoutPermission = exported.filter(
    (component) => component.permission === null && component.permission_source !== "declared",
  );
  const exportedProviders = exported.filter((component) => component.kind === "provider");
  const exportedServices = exported.filter((component) => component.kind === "service");
  const exportedReceivers = exported.filter((component) => component.kind === "receiver");
  const exportedActivities = exported.filter((component) => component.kind === "activity" || component.kind === "activity-alias");

  if (input.components.length > 0) {
    findings.push({
      finding_id: stableId("apf", { title: "exported-surface", count: exported.length }),
      category: "attack-surface",
      title: `Exported component surface (${exported.length} of ${input.components.length} declarations)`,
      statement: `${exportedActivities.length} exported activit${exportedActivities.length === 1 ? "y" : "ies"}, ${exportedServices.length} service(s), ${exportedReceivers.length} receiver(s) and ${exportedProviders.length} provider(s) are declared exported or exported by SDK default. ${exportedWithoutPermission.length} exported declaration(s) carry no component permission.`,
      kind: "derivation",
      confidence: "medium",
      review_priority:
        exportedProviders.length + exportedServices.length > 0
          ? "high"
          : exported.length > 0
            ? "medium"
            : "low",
      evidence_refs: componentEvidence(exported, 20),
      limitations: [
        "Export status is a static manifest projection. Android runtime effective state, permission enforcement and reachable code paths are not observed.",
        "An exported component is not by itself a vulnerability; it is a review priority.",
      ],
    });
    observed(
      "derivation",
      `${exported.length} component declaration(s) appear exported; ${exportedWithoutPermission.length} expose no component-level permission.`,
      "medium",
      componentEvidence(exported, 20),
      "Combined explicit android:exported and documented exported defaults from the manifest projection.",
      ["SDK-default inference is limited to declarations where the provider could establish it."],
    );
  }

  if (exportedProviders.length > 0) {
    findings.push({
      finding_id: stableId("apf", { title: "exported-providers", names: exportedProviders.map((item) => item.name) }),
      category: "attack-surface",
      title: `Exported content providers (${exportedProviders.length})`,
      statement: `Exported providers: ${exportedProviders.map((provider) => provider.name).join(", ")}. Provider authorities: ${[
        ...new Set(exportedProviders.flatMap((provider) => provider.authorities ?? [])),
      ].join(", ") || "not projected"}.`,
      kind: "fact",
      confidence: "high",
      review_priority: "high",
      evidence_refs: componentEvidence(exportedProviders),
      limitations: [
        "Provider URI grants, path permissions, runtime access checks and actual data exposure require separate review.",
      ],
    });
    next.push("Inspect each exported provider's implementation class and URI permission declarations before making any exposure claim.");
  }

  const sensitive = pkg?.permissions.filter((permission) => SENSITIVE_PERMISSIONS.has(permission)) ?? [];
  if (sensitive.length > 0) {
    findings.push({
      finding_id: stableId("apf", { title: "sensitive-permissions", permissions: sensitive }),
      category: "permission",
      title: `Sensitive runtime permissions requested (${sensitive.length})`,
      statement: `The manifest requests: ${sensitive.join(", ")}.`,
      kind: "fact",
      confidence: "high",
      review_priority: "medium",
      evidence_refs: packageEvidence,
      limitations: [
        "Declared permissions do not prove they are requested, granted or used at runtime.",
        "The sensitive list is a static review aid, not a malware or risk verdict.",
      ],
    });
    next.push("Trace where each sensitive permission is checked or used, rather than treating the declaration as behavior.");
  }

  const deepLinks = input.components.flatMap((component) =>
    component.intent_filters.flatMap((filter) =>
      filter.data
        .filter((data) => data.scheme !== null || data.host !== null)
        .map((data) => {
          const port = data.port === null ? "" : `:${data.port}`;
          const suffix = data.path ?? data.path_prefix ?? data.path_pattern ?? "";
          const uri =
            data.scheme !== null
              ? `${data.scheme}://${data.host ?? ""}${port}${suffix}`
              : `//${data.host ?? ""}${port}${suffix}`;
          return {
            component: component.name,
            uri,
            browsable: filter.categories.includes("android.intent.category.BROWSABLE"),
            evidence: component.evidence_id,
          };
        }),
    ),
  );
  if (deepLinks.length > 0) {
    findings.push({
      finding_id: stableId("apf", { title: "uri-intent-filters", links: deepLinks.map((link) => link.uri) }),
      category: "component",
      title: `URI/deep-link intent filters (${deepLinks.length})`,
      statement: `Declared URI filters include: ${[...new Set(deepLinks.map((link) => link.uri))].slice(0, 12).join(", ")}${deepLinks.length > 12 ? ", …" : ""}.`,
      kind: "derivation",
      confidence: "medium",
      review_priority: deepLinks.some((link) => link.browsable) ? "medium" : "low",
      evidence_refs: [...new Set(deepLinks.map((link) => link.evidence).filter((id): id is string => id !== null))].slice(0, 20),
      limitations: [
        "Intent filters are declarations; Android matching, exported status and runtime handlers are not computed here.",
        "BROWSABLE is reported only when the category is declared in the same filter.",
      ],
    });
  }

  if (input.signature !== null) {
    const schemes = Object.entries(input.signature.schemes)
      .filter(([, value]) => value !== null && typeof value === "object" && (value as { present?: unknown }).present === true)
      .map(([scheme]) => scheme);
    findings.push({
      finding_id: stableId("apf", { title: "signing", schemes }),
      category: "signing",
      title: schemes.length > 0 ? `APK signing schemes declared: ${schemes.join(", ")}` : "No signing scheme observed",
      statement:
        schemes.length > 0
          ? `The APK declares ${schemes.join(", ")} signing data with ${input.signature.signer_count ?? "unknown"} signer(s). Signatures were not cryptographically verified.`
          : "No v1/v2/v3/v3.1 signing block was observed by the static signature inspection.",
      kind: "fact",
      confidence: "medium",
      review_priority: schemes.length > 0 ? "low" : "high",
      evidence_refs: input.signature.evidence_id === null ? [] : [input.signature.evidence_id],
      limitations: [
        "Static structure only. No signature, certificate chain, rotation lineage, revocation or authenticity verification was performed.",
      ],
    });
    unknowns.push("APK signer identity and authenticity are unverified.");
    next.push("Verify the APK signature with apksigner or an equivalent trusted verifier outside this static workflow if provenance matters.");
  } else {
    unknowns.push("APK signing metadata was not inspected.");
  }

  const nativeLibraries = [
    ...new Set([...(input.native?.library_names ?? []), ...(input.native?.native_libraries_from_inventory ?? []), ...input.projectionNativeLibraries]),
  ];
  if (nativeLibraries.length > 0) {
    findings.push({
      finding_id: stableId("apf", { title: "native-code", libraries: nativeLibraries }),
      category: "native",
      title: `Native libraries present (${nativeLibraries.length})`,
      statement: `Native entries: ${nativeLibraries.slice(0, 20).join(", ")}${nativeLibraries.length > 20 ? ", …" : ""}.`,
      kind: "fact",
      confidence: "high",
      review_priority: "medium",
      evidence_refs: [
        ...new Set([
          ...(input.native?.evidence_ids ?? []),
          ...(input.projectionEvidenceId === null ? [] : [input.projectionEvidenceId]),
        ]),
      ].slice(0, 10),
      limitations: [
        "Library presence does not prove extraction, loading or execution.",
        "Native code was not lifted, decompiled or executed by this reader.",
      ],
    });
    next.push("Inspect JNI declarations and native-library loaders if the native surface matters to the question.");
    unknowns.push("Native library behavior and runtime loading are unknown.");
  }

  if (input.flutter !== null && input.flutter.detected) {
    findings.push({
      finding_id: stableId("apf", { title: "flutter", abis: input.flutter.abis }),
      category: "architecture",
      title: "Flutter build indicators detected",
      statement: `Flutter indicators are present for ABI(s): ${input.flutter.abis.join(", ") || "not reported"}.`,
      kind: "fact",
      confidence: "high",
      review_priority: "low",
      evidence_refs: input.flutter.evidence_id === null ? [] : [input.flutter.evidence_id],
      limitations: ["Flutter identification does not reconstruct Dart application logic."],
    });
    next.push("Use REA's Flutter-specific analysis path before attempting Dart-level conclusions.");
  }

  if (input.resources !== null) {
    observations.push({
      observation_id: stableId("apo", { kind: "fact", resource: input.resources.evidence_id }),
      kind: "fact",
      statement: `Apktool resource decoding reported ${input.resources.string_count ?? "unknown"} string entries across ${input.resources.table_count ?? "unknown"} table(s) and ${input.resources.locales.length} locale(s).`,
      confidence: "high",
      evidence_refs: input.resources.evidence_id === null ? [] : [input.resources.evidence_id],
      reasoning_summary: "Resource metadata and string tables were decoded from the APK with the caller-selected Apktool launcher.",
      limitations: ["Decoded resources are static declarations; resource reachability and runtime values are not observed."],
    });
  } else {
    limitations.push("Resource tables and localized strings were not decoded for this analysis.");
    unknowns.push("Resource/string evidence is absent; feature naming may be incomplete.");
    next.push("Configure REA_APKTOOL_COMMAND and rerun with resources enabled to inspect resource tables and localized strings.");
  }

  if (input.dexFiles.length > 0) {
    observed(
      "fact",
      `The APK container declares ${input.dexFiles.length} DEX entr${input.dexFiles.length === 1 ? "y" : "ies"}${input.runtimeFamilies.length > 0 ? ` and runtime famil${input.runtimeFamilies.length === 1 ? "y" : "ies"} ${input.runtimeFamilies.join(", ")}` : ""}.`,
      "high",
      [],
      "REA artifact inventory projected container entries; no code was executed.",
      ["Container inventory does not establish which DEX code is loaded or used."],
    );
  }

  const launchers = input.components.filter(
    (component) =>
      (component.kind === "activity" || component.kind === "activity-alias") &&
      component.actions.includes("android.intent.action.MAIN") &&
      component.categories.includes("android.intent.category.LAUNCHER"),
  );
  if (launchers.length > 0) {
    observed(
      "derivation",
      `Launcher entry point(s): ${launchers.map((component) => component.name).join(", ")}.`,
      "high",
      componentEvidence(launchers),
      "An activity/alias declaring MAIN plus LAUNCHER is a static launcher entry candidate.",
      ["Launcher declarations are static; the actual startup sequence and reachable code are not observed."],
    );
    next.push("Trace the launcher activity's onCreate and referenced classes to establish an observed static startup path.");
  }

  limitations.push(
    "Static analysis does not execute the APK and cannot establish runtime behavior, dynamic dispatch, reflection, server responses or granted permissions.",
  );
  limitations.push(
    "No code coverage metric is claimed: only selected classes/methods are inspected, not the entire decompiled program.",
  );
  unknowns.push("Runtime behavior, dynamic code loading and reflection targets are unknown.");
  unknowns.push("Application debuggable, usesCleartextTraffic and network-security-config flags were not projected by the package summary.");
  if (input.inspectedClassCount === 0) {
    unknowns.push("No class implementation was inspected; feature/architecture claims are limited to manifest declarations.");
  }
  if (input.featureStatuses.includes("unknown")) {
    unknowns.push("At least one feature question has no supporting static candidate class in this analysis.");
  }

  return {
    findings,
    observations,
    limitations: [...new Set(limitations)],
    unknowns: [...new Set(unknowns)],
    next_investigations: [...new Set(next)],
  };
}
