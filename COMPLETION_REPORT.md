# Completion report

- Date: 2026-12-17
- Project: **Nexrea 2.0.0** (`https://github.com/Mohammedsayeed-builder/Nexrea`)
- Upstream: `rea-agents@7.1.0` (tag commit `57fb885602b99388366fd3a55d2c0dbf3ac12ac3`, 285 tools)

## Delivered

1. **Reader-only MCP server** — 17 strict, annotated `nexrea_*` tools.
2. **Combined MCP server** — all 285 upstream REA tools listed unchanged, plus
   the 17 reader tools (302 total), with fail-closed collision checks.
3. **Real analysis orchestration** — package/manifest facts, components,
   signature structure, artifact inventory, static graph, resources, JNI,
   Flutter indicators, feature investigations, class/method inspection,
   reference tracing and bounded workflows.
4. **Evidence preservation** — upstream Evidence IDs, producing tools,
   subject SHA-256, parent IDs, coverage, limitations and unresolved-reference
   integrity checks.
5. **Persistence and reports** — restart-safe analyses, atomic state writes,
   mode-`0600` JSON/Markdown dossiers with SHA-256 and byte size.
6. **Tests** — 101 unit tests in 15 files and 26 real-process integration tests in 4 files.
7. **Documentation** — `README.md`, `SECURITY.md`, this report and `LICENSE`.
8. **Distribution** — one-line POSIX and PowerShell installers, generated
   `nexrea` / `nexrea-combined` commands, and `nexrea-connect` for
   OpenCode, Claude Code, Cursor, Codex, Gemini CLI, VS Code/Copilot, Windsurf
   and Claude Desktop.

## Verification environment

| Item | Value |
| --- | --- |
| OS | Linux `6.17.0-PRoot-Distro`, `aarch64` |
| Node | `v24.22.1` (Linux ARM64 build) |
| Java | OpenJDK `21.0.13.1` |
| APK | `ApiDemos-debug.apk`, 6,521,217 bytes |
| APK SHA-256 | `a9eecf37b26cd084855c530db81c2bb1b91f4c1b095a04f47aa7c20e2791f686` |
| JADX | headless MCP all-JAR `0.8.0` |
| Apktool | `3.0.3` |
| REA | `rea-agents@7.1.0`, 285 tools |
| MCP SDK | `1.32.2` |
| Zod | `4.6.7` |
| Vitest | `5.1.2` |

Fixtures were supplied from `/tmp/opencode/apk_reader/fixtures`. They are not
part of the package. The integration harness sets provider paths and a
600-second JADX operation timeout.

## Commands and results

```bash
cd Nexrea
npm run build
```

Result: TypeScript compilation succeeded; `dist/server/reader-main.js` and
`dist/server/combined-main.js` emitted.

```bash
PATH=/tmp/opencode/node-v24.22.1-linux-arm64/bin:$PATH npm test
```

Result: **15 files, 101 tests passed**.

```bash
PATH=/tmp/opencode/node-v24.22.1-linux-arm64/bin:$PATH npm run test:integration
```

Result: **4 files, 26 tests passed**, 302.02 s. No orphaned
`rea.mjs`/JADX/Apktool/vitest processes remained after the run.

The upstream was upgraded from 7.0.0 to 7.1.0 during completion because 7.1.0
removes the critical `cross-spawn` advisory reached through `frida` and adds 11
tools without removing any. The full suite was re-run and re-verified against
7.1.0; `rea-agents` remains pinned exactly.

Note: the Android/Termux system Node cannot load Vitest’s native rolldown
binding in this environment. The Linux Node build above is the verified
runtime. This is a host tooling constraint, not a server requirement.

## What the integration suite proved

### Catalog and proxy fidelity

- Reader-only server advertises exactly 17 tools, all in the
  `nexrea_*` namespace, with object input schemas, descriptions and
  `openWorldHint: false`.
- Direct REA advertises 285 tools.
- Combined server advertises 302 tools: the 285 upstream tools first, in the
  same order, then 17 reader tools.
- Every upstream `Tool` object is deep-equal to the direct REA listing.
- A deterministic upstream success result is byte-for-byte equal between
  direct REA and combined mode.
- An upstream structured failure is byte-for-byte equal between direct REA and
  combined mode.
- Protocol errors preserve the same JSON-RPC code, message and data.
- Unknown reader tools return `-32602` rather than an internal error.

### Real REA/JADX/Apktool analysis

Deep analysis of the verified ApiDemos APK completed with status `complete`.
Observed and asserted facts:

- package `io.appium.android.apis`
- version `6.0.18`, version code `44`
- minSdk `26`, targetSdk `33`
- 2,876 classes reported by REA package summary
- 869 resources
- 355 components (paginated across the full set)
- 967 decoded resource strings and `en` locale present
- 13 DEX entries
- signing schemes include v2 with 1 signer; signer certificate SHA-256
  `73c9524ffc862b22e62c1208425830c0973b9a98636c8422b1a7671cdee28fde`;
  `verified: false`
- graph >700 nodes and >1,000 edges, zero truncated graph pages at the tested
  caps
- zero unresolved Evidence references
- component filters: 4 providers, ≥330 exported, ≥300 exported without a
  component-level permission
- findings ordered by review priority, with fact/derivation/hypothesis labels
  and Evidence refs
- class `io.appium.android.apis.ApiDemos` inspected; `onCreate` decompiled with
  a non-empty source excerpt and Evidence ID
- reference trace and bounded reverse workflow completed with explicit depth,
  node budget and truncation state
- second feature investigation completed with status in
  `supported|weak|unknown`
- class-name search recorded Evidence and coverage

### Error, progress and cancellation paths

- Relative path, non-`.apk` extension, non-ZIP content and missing files are
  rejected as `APK_INPUT_REJECTED`; no analysis is created.
- Invalid analysis IDs fail as `INVALID_INPUT`; unknown but well-formed IDs
  fail as `READER_ANALYSIS_NOT_FOUND`.
- Missing JADX fails closed as `REA_PROVIDER_UNAVAILABLE`.
- Progress notifications were observed during analysis.
- Cancellation was requested, observed and persisted as `cancelled`; the server
  remained usable afterwards.

### Reports and persistence

- JSON report path is `<NEXREA_REPORTS_DIR>/<analysis_id>.json`; file mode
  is `0600`; schema is `1.0`.
- Report includes generator identity, `static_only: true`, full analysis,
  dossier, target SHA-256, zero unresolved Evidence, and the static-only
  disclaimer.
- Markdown report path is `<NEXREA_REPORTS_DIR>/<analysis_id>.md`; file mode
  is `0600`; includes identity, coverage, findings, evidence index and no
  `undefined` placeholders.
- A fresh reader process lists the persisted analysis and returns the same
  target digest.

## Design decisions

- **Orchestrate, do not fork REA.** The upstream checkout is untouched. The
  pinned `rea-agents` package is launched as an MCP child process.
- **Two entry points.** `reader-main` offers a narrow static surface;
  `combined-main` is transparent and includes all upstream capabilities.
- **Fail closed.** Startup compatibility checks and collision checks prevent
  silent shadowing or a degraded catalog.
- **Summary-first.** The dossier overview stays below the configured 24,000
  character budget while full detail remains pageable or persisted.
- **Evidence IDs are not rewritten.** Reader-generated IDs refer to the
  producing REA session, and integrity is reported rather than hidden.
- **No runtime claims.** Static structure, candidate code and reference chains
  are labelled as such.

## Not proven / explicit boundaries

The following are **not** claimed by this work:

- Live behavior on a device, emulator or Android runtime.
- Runtime call order, reflection, dynamic dispatch, JNI invocation, network
  traffic, authentication outcomes or user-visible behavior.
- APK signature trust, certificate validation, malware or vulnerability
  classification.
- Windows, macOS or Android/Termux server execution.
- REA versions other than `7.1.0`, or tool counts other than 285.
- JADX/Apktool versions other than the verified `0.8.0` / `3.0.3`.
- APKs other than the verified ApiDemos fixture; obfuscated, packed or
  multi-split APKs were not exercised.
- A positive Flutter detection on a real Flutter APK (the code path exists;
  ApiDemos exercises the not-detected path).
- Successful JNI/native-library binding on an APK that ships `.so` files.
- JEB, ADB, Frida or other REA providers beyond readiness reporting.
- Upstream device/runtime tools invoked through combined mode.
- Any specific third-party MCP client’s UI, retry or progress rendering.
- Encryption at rest for state/reports.
- Multi-tenant isolation or provider-binary sandboxing.

## Residual risks

- Decompilation is resource-intensive; adversarial APKs can exhaust CPU,
  memory or disk. Use quotas and conservative provider settings.
- APK-derived text is untrusted and may contain prompt-injection attempts.
  Consumers must treat it as data.
- Reports contain sensitive code and path information; mode `0600` is not
  encryption.
- The combined server intentionally exposes upstream REA’s broader toolset,
  including any device/runtime tools. That surface is outside the reader’s
  static-only guarantee.
- Cancellation cleanup of provider children is best-effort.
- `npm audit --omit=dev` still reports 3 moderate advisories in `frida`’s
  `minimatch` dependency. `frida` is an optional upstream REA dependency, is
  not used by any `nexrea_*` static path, and is not invoked by this
  project’s tests. The earlier critical `cross-spawn` advisories were removed
  by the 7.1.0 upgrade.

## Reproduce

1. Install Node 24 on Linux, JDK 17+ and the pinned npm dependencies.
2. Provide the verified APK, JADX all-JAR and Apktool launcher via
   `NEXREA_FIXTURES_DIR`.
3. Run `npm run build`, `npm test`, then `npm run test:integration` with the
   Linux Node on `PATH`.
4. Optionally register `dist/server/reader-main.js` in an MCP client and run
   `nexrea_capabilities` followed by `nexrea_analyze`.

See `README.md` for configuration and `SECURITY.md` for the threat model.
