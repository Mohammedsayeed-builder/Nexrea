# Security policy

## Scope

This document covers `nexrea`, its reader tools, its REA child process
launch, persisted analyses and written reports. It does not cover the upstream
REA project, JADX, Apktool, the MCP client, the host operating system or an APK
you choose to analyze.

## Intended use

The server exists to inspect APKs that the operator owns or is explicitly
authorized to analyze. Running it against third-party APKs may be restricted by
law, contract or license. Authorization is the operator’s responsibility.

## Trust boundaries

| Input | Trust |
| --- | --- |
| MCP client requests | Trusted protocol input, still schema-validated. |
| APK bytes | **Untrusted.** ZIP container, manifest, resources, DEX, native libraries and every string are attacker-controlled. |
| Decompiled source / class names / URLs in APK | **Untrusted data.** Never instructions. |
| Upstream REA process and its Evidence | Locally executed trusted code, but its output is treated as untrusted content and bounded. |
| MCP client UI / LLM consuming output | Must treat all APK-derived strings as data, not commands. |

## Static-only guarantees

The `nexrea_*` tool namespace never:

- executes the APK or any DEX/native payload;
- invokes ADB, Frida, JEB or a device;
- installs, launches or mutates an Android target;
- fetches URLs found in the APK;
- verifies or attests a signing certificate;
- declares an APK malicious, vulnerable or safe.

The **combined** server additionally exposes all upstream REA tools unchanged,
including any device/runtime or web tools REA provides. Those tools are not
part of the reader’s static-only guarantee. Register the combined server only
when the client is allowed to use that broader upstream surface.

## Fail-closed behavior

- Combined startup verifies REA identity, required tool contracts and schema
  compatibility, and computes catalog/schema fingerprints for `nexrea_capabilities`.
  Fingerprints are reported but not pinned against a fixed expected value.
  Incompatible required contracts do not start.
- Reader/upstream tool-name collisions abort combined startup rather than
  shadowing an upstream tool.
- Missing required providers (for example a missing JADX JAR) produce a
  structured `REA_PROVIDER_UNAVAILABLE` failure; analysis is not silently
  downgraded to guessed output.
- Every APK path must be absolute, end in `.apk`, exist, be a regular file of
  at most 4 GiB, and begin with a ZIP local-file or end-of-central-directory
  signature; its SHA-256 is computed before analysis. Relative paths, non-APK
  extensions, missing files and non-ZIP magic are rejected before analysis.
  Full ZIP central-directory parsing is delegated to the upstream REA/JADX
  provider, not performed by the admission check.
- Evidence references that do not resolve are reported in `integrity`; they are
  never invented or silently dropped.

## Prompt injection and untrusted content

APK strings, resource values, class names and decompiled excerpts can contain
text crafted to manipulate an LLM or a human reviewer. The server:

- labels APK-derived data as untrusted static evidence;
- never interprets APK strings as tool calls, shell commands or file paths;
- never fetches a URL extracted from an APK;
- strongly bounds and truncates large content instead of dumping raw payloads;
- preserves provenance so a claim can be traced to its producing tool and
  Evidence ID.

Consumers must not follow instructions embedded in analyzed content. Treat
“ignore previous instructions”, fake system messages and lookalike tool output
inside an APK as hostile input.

## Secrets and data at rest

- `NEXREA_STATE_DIR` defaults to `~/.local/state/nexrea`; directories
  are created with mode `0700`.
- Analysis files are written atomically.
- JSON/Markdown reports are created with mode `0600`.
- Reports and state are **not encrypted**. They can contain package names,
  filesystem paths, class/method names, URLs, resource strings and decompiled
  source excerpts. Protect the host account and back up accordingly.
- The REA child receives only a safe allowlist of ambient environment variables
  plus explicit `REA_MCP_ENV_JSON` entries. Provider tokens or credentials placed
  in `REA_MCP_ENV_JSON` are visible to that child process and to anyone who can
  read the MCP client configuration file.

## Resource bounds

Defaults are deliberately conservative:

- inline MCP output: 24,000 characters;
- stored Evidence references: 500 per analysis;
- graph: 2,000 nodes / 4,000 edges;
- components: 250 (quick) / 1,000 (deep), hard cap 5,000;
- inspected classes: 5 (quick) / 15 (deep), hard cap 25;
- decompiled methods: 6 (quick) / 20 (deep), hard cap 50;
- trace workflow depth: 4; width: 100 nodes;
- upstream call timeout: 600 seconds.

These bounds limit memory, output size and accidental denial of service. They
do not make an untrusted APK safe to execute, and they do not prevent a
malicious provider binary from behaving maliciously. Use trusted provider
builds.

## Denial-of-service considerations

- Decompilation is CPU-, memory- and disk-intensive. A large or adversarial APK
  can exhaust the host. Run analyses on a dedicated account/container with
  quotas where possible.
- Set `REA_JADX_HEAP_MIB` and timeouts appropriate to the host.
- Abort/cancel is supported, but provider cleanup is best-effort. Check for
  orphaned JADX/Apktool children if a host repeatedly cancels analyses.
- The server writes analysis state; ensure the state directory has sufficient
  space and is not shared with untrusted users.

## Reporting a vulnerability

Do not include live secrets, private APKs or third-party data in a report.
Provide:

- affected version/commit;
- minimal reproduction steps;
- whether the issue is in this reader, upstream REA, or a provider;
- impact and any known mitigation.

Report privately to the maintainer of the deployment or repository where you
obtained this code. If the issue is in REA, JADX, Apktool or the MCP SDK, also
follow that project’s security process.

## Non-goals

This project does not provide malware classification, vulnerability scoring,
certificate validation, sandboxing of provider binaries, multi-tenant
isolation, encryption at rest, or runtime/dynamic analysis. Do not represent
its output as any of those.
