# Install verification matrix

This page records which install commands were actually executed, on which
host, and what was observed for Nexrea **2.0.0**. It is deliberately narrower
than the README: a row is marked **PASS** only when the command completed,
`doctor` reported the Node/build/REA checks as `OK`, and the installed server
answered an MCP `initialize` request with `Nexrea 2.0.0` and listed 17
`nexrea_*` tools.

## Environment

| Item | Value |
| --- | --- |
| Date | 2026-12-17 to 2026-12-18 |
| Host | Debian 13 (trixie), aarch64, proot/Termux userland |
| Node | 24.22.1 (`/tmp/opencode/node-v24.22.1-linux-arm64`); host Node 26.13.1 |
| npm | 11.19.1 (bundled with Node 24.22.1); 12.2.3 (host Termux npm) |
| Bun | 1.4.5 |
| pnpm | 10.34.10 |
| PowerShell | 7.7.1 (Linux `pwsh`) |
| Java | OpenJDK 21.0.13.1 |
| Package | `nexrea-mcp@2.0.0`; registry tarball shasum `af0308ed…` (local rows 3 and 6–9 used the earlier `38fda2e1…` pack with the same `dist/` and `scripts/`) |
| Source | workspace tree at 2.0.0; published GitHub release assets |
| Release | `v2.0.0` with `Nexrea-v2.0.0.tar.gz` + `.sha256` |

The host is ARM64 Linux inside proot, not a native Windows or macOS machine.
Those platform rows are marked accordingly.

## What “PASS” means

For every passing install row the installed files were checked with:

```bash
nexrea-connect doctor
```

and an MCP stdio handshake:

```json
{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"verify","version":"1"}}}
```

The expected response includes `"name":"Nexrea","version":"2.0.0"` and
`tools/list` returns 17 reader tools. Installer and menu rows were also
checked in a real pseudo-terminal (`script -qefc ...`) for the animated dragon
and in redirected non-TTY output for the static fallback.

## Verified locally for 2.0.0

| # | Method | Exact command shape | Result |
| --- | --- | --- | --- |
| 1 | Unit tests | `npm test` (Node 24.22.1) | PASS (101/101 tests in 15 files; includes the 8-frame/11-line/52-column dragon tests and the 2.0.0 identity tests) |
| 2 | Integration tests | `npm run test:integration` (Node 24.22.1, real JADX 0.8.0 + Apktool 3.0.3 + ApiDemos) | PASS (26/26 tests in 4 files, 302.02 s) |
| 3 | npm 11, local packed tarball, scripts skipped | `NEXREA_NO_CONNECT=1 npm install -g --prefix DIR --ignore-scripts --omit=optional --no-audit --no-fund /tmp/opencode/nexrea-mcp-2.0.0.tgz` | PASS (129 packages in 490 s; three bin symlinks; `doctor` Node/build/REA OK; handshake `Nexrea 2.0.0`, 17 tools, all `nexrea_*`) |
| 4 | Client menu static fallback | `printf 'q\n' \| HOME=DIR node scripts/connect.mjs menu` | PASS (exit 0, 916 bytes, 0 ESC bytes, static dragon frame, `Nexrea 2.0.0`, `Created by Mohammed Sayeed`) |
| 5 | Client registration, isolated HOME | `HOME=DIR node scripts/connect.mjs install cursor`; `print cursor`; `print opencode`; `print json` | PASS (wrote `~/.cursor/mcp.json` with `mcpServers.nexrea` pointing at the installed `reader-main.js`; all printed configs use the `nexrea` key) |
| 6 | POSIX installer, local source archive, PTY | `HOME=DIR NEXREA_TARBALL=nexrea-src-2.0.0.tar.gz script -qefc "bash scripts/install.sh --home DIR --bin-dir DIR --no-connect"` | PASS (exit 0, 281 s; prebuilt `dist`; dragon PTY animated, 7 cursor-ups, `Version 2.0.0`, `Action Install`, `Source Mohammedsayeed-builder/Nexrea@main`, `Nexrea 2.0.0 installed`; three bin wrappers; `doctor` OK; handshake `Nexrea 2.0.0`, 17 tools) |
| 7 | POSIX installer re-run, non-TTY static fallback | same command with stdout/stderr redirected | PASS (exit 0, 272 s; 1,448 bytes, 0 ESC bytes; static dragon frame, `Version 2.0.0`, `Action Update`, `Nexrea 2.0.0 installed`; `doctor` OK; handshake `Nexrea 2.0.0`, 17 tools) |
| 8 | PowerShell installer, local ZIP, Linux `pwsh`, PTY | `pwsh -NoProfile -File scripts/install.ps1 -InstallDir DIR -BinDir DIR -ZipUrl http://127.0.0.1:PORT/nexrea-src-2.0.0.zip -NoConnect` | PASS (exit 0, 198 s; prebuilt `dist`; dragon PTY animated, 7 cursor-ups, `Version 2.0.0`, `Action Install`, `Nexrea 2.0.0 installed`; `.cmd` wrappers written; `doctor` OK; handshake `Nexrea 2.0.0`, 17 tools) |
| 9 | PowerShell installer, non-TTY static fallback | `NEXREA_NO_ANIMATION=1 CI=1 pwsh -NoProfile -File scripts/install.ps1 ... -NoConnect -NoLink` with redirected output | PARTIAL (static banner verified: 759 bytes, 0 ESC bytes, `Version 2.0.0`, `Action Install`; `npm ci` failed with `ENOTCACHED` in the isolated offline retry, so the install, `doctor` and handshake were not completed) |
| 10 | npm 12, npm registry, scripts skipped | `npm install -g --prefix DIR --install-strategy=shallow --ignore-scripts --no-audit --no-fund nexrea-mcp@2.0.0` | PASS (npm 12.2.3, 135 packages in 386 s; three bin symlinks; `doctor` Node/build/REA OK; handshake `Nexrea 2.0.0`, 17 tools) |
| 11 | Bun, npm registry | `bun add -g nexrea-mcp@2.0.0` | PASS (Bun 1.4.5, 132 packages in 70 s; two postinstalls blocked by Bun's default trust policy; three bin symlinks; `doctor` OK; handshake `Nexrea 2.0.0`, 17 tools) |
| 12 | Bun, `bunx` registry execution | `bun x --package nexrea-mcp@2.0.0 nexrea-connect doctor` | PASS (108 s; 719 packages resolved, downloaded and extracted; `doctor` OK; handshake `Nexrea 2.0.0`, 17 tools) |
| 13 | GitHub Release archive, POSIX static | download `Nexrea-v2.0.0.tar.gz` + `.sha256`; `NEXREA_NO_ANIMATION=1 CI=1 NEXREA_TARBALL=... bash scripts/install.sh --home DIR --bin-dir DIR --no-connect` | PASS (checksum OK; 1,562 s; prebuilt `dist`; 0 ESC bytes; three wrappers; `doctor` OK; handshake `Nexrea 2.0.0`, 17 tools) |

### Evidence notes

**1–2. Tests.** `npm test` passed 101 tests in 15 files. The integration suite
passed 26 tests in 4 files in 302.02 s with real JADX 0.8.0, Apktool 3.0.3 and
the ApiDemos fixture. No orphaned `rea.mjs`/JADX/Apktool/vitest processes
remained after the run.

**3. npm 11 local tarball.** The isolated prefix contained `nexrea`,
`nexrea-combined` and `nexrea-connect` symlinks. `doctor` reported Node,
build and REA as `OK`. The handshake returned `Nexrea 2.0.0` with 17 tools,
all in the `nexrea_*` namespace. The install used `--ignore-scripts` and
`NEXREA_NO_CONNECT=1`; the client menu was exercised separately.

**4–5. Menu and client registration.** With stdin/stdout redirected,
`node scripts/connect.mjs menu` printed the static frame and usage hint,
exited 0, and emitted zero ESC bytes. With an isolated `HOME`,
`nexrea-connect install cursor` wrote `~/.cursor/mcp.json` containing the
`nexrea` key, the Node path and the installed `dist/server/reader-main.js`
path. `print cursor`, `print opencode` and `print json` all emitted the
`nexrea` entry.

**6–7. POSIX installer.** `install.sh` used the local `Nexrea-main` source
archive, selected the prebuilt `dist`, installed 96 production packages with
`npm ci --omit=dev --omit=optional`, linked the three commands and printed:

```text
\||/  Nexrea installer
      Created by Mohammed Sayeed
...
  Version    2.0.0
  Action     Install
  Node       24.22.1 · npm 11.19.1
  • Using prebuilt dist from the archive
  \||/  Nexrea 2.0.0 installed
```

The PTY capture contained 7 cursor-up escapes (`ESC[11A`) and the final
banner. The re-run against the same directories redirected to a file
produced 1,448 bytes with zero ESC bytes, a single static frame,
`Action Update`, `Version 2.0.0` and `Nexrea 2.0.0 installed`; the installed
`doctor` and handshake still passed. Both runs used `--no-connect`, so the
post-install client menu was not opened in these rows.

**8–9. PowerShell installer.** The Linux `pwsh` 7.7.1 run downloaded the
local ZIP from a localhost HTTP server, selected prebuilt `dist`, ran the
pinned production install, wrote `nexrea.cmd`, `nexrea-combined.cmd` and
`nexrea-connect.cmd` to the test bin directory, and printed the dragon
banner with `Version 2.0.0`, `Action Install`, `Created by Mohammed Sayeed`
and `Nexrea 2.0.0 installed`. The PTY capture contained 7 cursor-ups and
cursor hide/show. The non-TTY retry printed only the static frame with zero
ESC bytes, but its `npm ci` failed with `ENOTCACHED` because the isolated
test `HOME` had an empty npm cache; it is recorded as partial, not a pass.
The `.cmd` wrappers are Windows command files; they were written on Linux
but cannot be executed natively here.

**10–12. Live registry installs (npm 12, Bun, bunx).** The host npm 12.2.3
installed `nexrea-mcp@2.0.0` from the public registry into an isolated prefix
with `--install-strategy=shallow --ignore-scripts` (135 packages, 386 s),
created the three bin symlinks, and the host Node 26.13.1 passed `doctor` and
the MCP handshake (`Nexrea 2.0.0`, 17 `nexrea_*` tools). Bun 1.4.5 installed
the registry package globally in 70 s (132 packages; Bun reported two
postinstalls blocked by its default trust policy, but the three bin symlinks,
`doctor` and handshake all passed). `bun x --package nexrea-mcp@2.0.0
nexrea-connect doctor` resolved and extracted the package in 108 s and
printed the Node/build/REA `OK` lines; a handshake against the cached
`reader-main.js` returned `Nexrea 2.0.0` and 17 tools.

**13. GitHub Release archive.** The two published release assets were
downloaded from the `v2.0.0` release URL; `sha256sum -c` reported `OK`. The
extracted archive contained `nexrea-mcp` 2.0.0 with no old-brand text, and
its POSIX installer ran in non-TTY mode (`NEXREA_NO_ANIMATION=1 CI=1`) using
the prebuilt `dist`: exit 0 after 1,562 s, zero ESC bytes, `Version 2.0.0`,
`Action Install`, three bin wrappers, `doctor` OK and handshake `Nexrea
2.0.0`, 17 tools.

## Not yet live-tested for 2.0.0

The following methods are documented but were **not** executed against the
2.0.0 package on this host. They are not claimed as passing for this release.

| Method | Exact command shape | Status |
| --- | --- | --- |
| pnpm, npm registry | `pnpm add -g nexrea-mcp@2.0.0` | not run yet |
| POSIX one-line installer, live raw `main`, PTY | `curl -fsSL https://raw.githubusercontent.com/Mohammedsayeed-builder/Nexrea/main/scripts/install.sh \| bash -s -- --home DIR --bin-dir DIR --no-connect` | not run yet |
| Bun, GitHub spec pinning tag `v2.0.0` | `bun add -g github:Mohammedsayeed-builder/Nexrea#v2.0.0` | not run yet |
| npm 12 registry with lifecycle scripts | `npm install -g --install-strategy=shallow --allow-scripts=nexrea-mcp nexrea-mcp@2.0.0` | not run for 2.0.0 |
| npx, npm registry | `npx -y -p nexrea-mcp@2.0.0 nexrea-connect doctor` | not run for 2.0.0 |
| pnpm dlx, npm registry | `pnpm dlx --package=nexrea-mcp@2.0.0 nexrea-connect doctor` | not run for 2.0.0 |
| npm GitHub spec | `npm install -g --allow-git=all --install-strategy=shallow --omit=optional github:Mohammedsayeed-builder/Nexrea` | not run for 2.0.0 |
| pnpm GitHub spec | `pnpm add -g github:Mohammedsayeed-builder/Nexrea` | not run for 2.0.0 |
| git clone + build | `git clone ... && npm ci && npm run build` | not run for 2.0.0 |
| Homebrew local tap / published shorthand | `brew install ...` | no published tap; not run for 2.0.0 |
| Native Windows `cmd.exe` / Windows PowerShell | `install.ps1` in Windows PowerShell | not available on this host |
| Native macOS | `scripts/install.sh` on macOS | not available on this host |

## Installer TUI and animation checks

- Each script embeds the same 8 ASCII dragon frames; every frame is 11 lines
  high and at most 52 columns wide with version `2.0.0`. Frame 0 equals frame
  7, giving a 7-state cycle with a static start/end frame. These invariants
  are checked by `tests/unit/install-animation.test.ts`.
- `scripts/install.sh`: animates only when stdout is a TTY, `--no-tui` /
  `NEXREA_NO_TUI=1` is absent, `NO_COLOR` is unset, `TERM` is not `dumb`, and
  `NEXREA_NO_ANIMATION` is not `1`; `CI` skips the post-install menu.
- `scripts/install.ps1`: animates only when output is not redirected, `CI` is
  not set, `TERM` is not `dumb`, and `NEXREA_NO_ANIMATION` is not `1`.
- `scripts/connect.mjs menu`: animates only on an interactive colour TTY with
  no `--no-tui`, no `NO_COLOR`, `TERM` not `dumb`, no `CI`, and
  `NEXREA_NO_ANIMATION` not `1`.
- Verified PTY captures for 2.0.0: POSIX installer, PowerShell installer.
  Verified static captures: POSIX update (0 ESC bytes), client menu
  (0 ESC bytes).

## Cleanup

Every local test install directory, isolated `HOME`, bin directory, source
archive and HTTP server used for these rows is deleted after the run. A
final check is made for `nexrea`, `nexrea-connect` or `nexrea-combined`
binaries outside the source checkout and for stray test directories under
`/tmp/opencode`.

## Not verified

- Native Windows `cmd.exe` execution of generated `.cmd` wrappers.
- Native macOS execution.
- Homebrew formula/tap installation for 2.0.0.
- pnpm registry (`pnpm add -g`) and `pnpm dlx` for 2.0.0.
- The POSIX one-line installer fetched live from raw `main` for 2.0.0.
- npm 12 with lifecycle scripts allowed (`--allow-scripts=nexrea-mcp`).
- npm/pnpm GitHub-spec installs and Bun's GitHub tag spec for 2.0.0.
- `npx` registry execution and `git clone` + build for 2.0.0.
- Lifecycle-script execution: every passing registry/banner row used
  `--ignore-scripts`, `--no-connect` or a non-TTY fallback; interactive
  post-install client registration through the installer was not exercised
  end-to-end in these rows (registration was tested separately).
- A live MCP client session in a GUI; only stdio handshakes and config files
  were checked.
