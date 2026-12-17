# Install verification matrix

This page records which install commands were actually executed, on which
host, and what was observed. It is deliberately narrower than the claims in
the README: a command is only marked **PASS** when it completed, `doctor`
reported the Node/build/REA checks as `OK`, and the installed server answered
an MCP `initialize` request with `REAforge 1.0.3` and listed 17 tools.

## Environment

| Item | Value |
| --- | --- |
| Dates | 2026-12-16 (earlier 1.0.1 paths) and 2026-12-17 (1.0.3 paths) |
| Host | Debian 13 (trixie), aarch64, proot/Termux userland |
| Node | 24.22.1 (`/tmp/opencode/node-v24.22.1-linux-arm64`); host Node 26.13.1 |
| npm | 11.19.1 (bundled with Node 24.22.1); 12.2.3 (host Termux npm) |
| Bun | 1.4.5 |
| pnpm | 10.34.10 |
| Homebrew | 7.0.21 (Linux ARM64) |
| PowerShell | 7.7.1 (Linux `pwsh`) |
| Java | OpenJDK 21.0.13.1 |
| Package | `reaforge-mcp@1.0.3` (`latest`; `dist.shasum` `169270b0e099f01cad1cbb03fd684725fe0e428b`) |
| Release | GitHub Release `v1.0.3` workflow `success`; `REAforge-v1.0.3.tar.gz` SHA-256 `b78e14017610d77c345049decfe7fe2ab82922e7214d71d3106c1f1211c9f8a7` |
| Source | workspace tree at 1.0.3 (release tag `v1.0.3`, commit `28985e5`) |

The host is ARM64 Linux inside proot, not a native Windows or macOS machine.
Those platform rows are marked accordingly.

## What “PASS” means

For every passing row the installed files were checked with:

```bash
reaforge-connect doctor
```

and an MCP stdio handshake:

```json
{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"verify","version":"1"}}}
```

The expected response includes `"name":"REAforge","version":"1.0.3"` and
`tools/list` returns 17 reader tools. Installer and menu rows were also
checked in a real pseudo-terminal (`script -qec ...`) for the animated dragon
and in redirected non-TTY output for the static fallback.

## Verified live for 1.0.3

| # | Method | Exact command shape | Result |
| --- | --- | --- | --- |
| 1 | Bun, npm registry | `bun add -g reaforge-mcp@1.0.3`; `reaforge-connect doctor`; `reaforge-connect menu`; `bunx --package reaforge-mcp@1.0.3 reaforge-connect doctor`; `bunx reaforge-mcp@1.0.3` | PASS (132 packages, 39 s; 2 postinstalls blocked; doctor OK; menu PTY animated f0–f5, 7 cursor-ups, wrote Cursor config; handshake `REAforge 1.0.3`, 17 tools; both `bunx` forms passed; removed) |
| 2 | pnpm, npm registry | `pnpm add -g reaforge-mcp@1.0.3`; `reaforge-connect doctor`; `reaforge-connect menu` | PASS (132 packages, 435 s; build scripts blocked; doctor OK; menu PTY animated f0–f5, 7 cursor-ups, wrote Cursor config; handshake `REAforge 1.0.3`, 17 tools; removed) |
| 3 | POSIX installer, local source archive, PTY | `REAFORGE_TARBALL=reaforge-src-1.0.3.tar.gz bash scripts/install.sh --home DIR --bin-dir DIR --no-connect` | PASS (exit 0, 225 s; prebuilt `dist`; dragon PTY animated, 7 cursor-ups, `Version 1.0.3`, `Action Install`, `REAforge 1.0.3 installed`; doctor OK; handshake `REAforge 1.0.3`, 17 tools) |
| 4 | POSIX installer re-run, non-TTY static fallback | same command with stdout/stderr redirected | PASS (exit 0, 445 s; 1,426 bytes, 0 ESC bytes; static dragon frame, `Action Update`, `Version 1.0.3`, `REAforge 1.0.3 installed`; doctor OK) |
| 5 | PowerShell installer, local ZIP, Linux `pwsh`, PTY | `pwsh -NoProfile -File scripts/install.ps1 -InstallDir DIR -BinDir DIR -ZipUrl http://127.0.0.1:PORT/reaforge-src-1.0.3.zip -NoConnect` | PASS (exit 0, 864 s; prebuilt `dist`; dragon PTY animated f0–f5, 7 cursor-ups, cursor hide/show, `Version 1.0.3`, `Action Install`, `REAforge 1.0.3 installed`; `.cmd` wrappers written; doctor OK; handshake `REAforge 1.0.3`, 17 tools) |
| 6 | PowerShell installer, non-TTY static fallback | `REAFORGE_NO_ANIMATION=1 CI=1 pwsh -NoProfile -File scripts/install.ps1 ... -NoConnect -NoLink` with redirected output | PASS (exit 0, 435 s; 1,302 bytes, 0 ESC bytes; static frame only, `Version 1.0.3`, `Action Install`, `REAforge 1.0.3 installed`; doctor OK; handshake `REAforge 1.0.3`, 17 tools) |
| 7 | Client menu static fallback | `printf 'q\n' \| HOME=DIR node scripts/connect.mjs menu` (plain, with `REAFORGE_NO_ANIMATION=1`, and with `--no-tui`) | PASS (all three exit 0, 922 bytes, 0 ESC bytes, static frame, `REAforge 1.0.3`, `Created by Mohammed Sayeed`) |
| 8 | npm 12, npm registry (scripts skipped) | `npm install -g --prefix DIR --install-strategy=shallow --ignore-scripts --prefer-offline --maxsockets=8 --omit=dev --omit=optional reaforge-mcp@1.0.3` | PASS (135 packages in 4 min; three bin symlinks written; doctor OK; handshake `REAforge 1.0.3`, 17 tools; dirs removed) |
| 9 | POSIX one-line installer, live raw `main`, PTY | `curl -fsSL https://raw.githubusercontent.com/Mohammedsayeed-builder/REAforge/main/scripts/install.sh \| bash -s -- --home DIR --bin-dir DIR --no-connect` | PASS (exit 0, 1,022 s; prebuilt `dist`; dragon PTY animated — 7 cursor-ups, 3 fire-breath frames; `Version 1.0.3`, `Source Mohammedsayeed-builder/REAforge@main`, `REAforge 1.0.3 installed`; three bin wrappers; doctor OK; handshake `REAforge 1.0.3`, 17 tools; dirs removed) |
| 10 | Bun, GitHub spec pinning tag `v1.0.3` | `bun add -g github:Mohammedsayeed-builder/REAforge#v1.0.3`; `reaforge-connect doctor`; `reaforge-connect menu` | PASS (132 packages, 81 s; 2 postinstalls blocked; doctor OK; menu PTY animated f0–f5, 7 cursor-ups, wrote Cursor config; handshake `REAforge 1.0.3`, 17 tools; removed) |
| 11 | Release archive, Method 9 | `REAforge-v1.0.3.tar.gz` + `.sha256` downloaded from the GitHub Release; `sha256sum -c`; extract, `npm ci --omit=dev --omit=optional --no-audit --no-fund --prefer-offline`, `node scripts/connect.mjs doctor` | PASS (SHA-256 `b78e14017610d77c345049decfe7fe2ab82922e7214d71d3106c1f1211c9f8a7` OK; 8 dragon markers in each script; 96 packages, 884 s; doctor OK; handshake `REAforge 1.0.3`, 17 tools; dirs removed) |
| 12 | Unit tests | `npm test` (Node 24.22.1) | PASS (101/101 tests in 15 files; includes 8-frame/11-line/52-column dragon frame tests and 1.0.3 identity tests) |
| 13 | Integration tests | `npm run test:integration` (Node 24.22.1, real JADX 0.8.0 + Apktool 3.0.3 + ApiDemos) | PASS (26/26 tests in 4 files, 290.38 s) |

### Evidence notes

**1. Bun registry.** `bun add -g reaforge-mcp@1.0.3` took 38.73 s
(132 packages) and printed `Blocked 2 postinstalls` (expected for optional
`frida` and REAforge's own postinstall). The three bin links pointed at
`reaforge-mcp/dist/server/reader-main.js`, `dist/server/combined-main.js` and
`scripts/connect.mjs`. `doctor` reported Node, build and REA as `OK`. Running
`reaforge-connect menu` in a PTY produced animation frames `f0`–`f5`, cursor
hide/show, 7 cursor-ups, `1.0.3`, `Created by Mohammed Sayeed`, and wrote
`~/.cursor/mcp.json`. The handshake returned `REAforge 1.0.3` with 17 tools.
In a clean sub-home, `bunx --package reaforge-mcp@1.0.3 reaforge-connect doctor`
reported Node/build/REA `OK`, and `bunx reaforge-mcp@1.0.3` answered the
handshake with `REAforge 1.0.3` and 17 tools.

**2. pnpm registry.** After pointing `PNPM_HOME` at the isolated test home,
`pnpm add -g reaforge-mcp@1.0.3` installed 132 packages in 7 m 13 s
(435 s) and warned `Ignored build scripts: frida@17.23.2, reaforge-mcp@1.0.3`.
`doctor` reported Node, build and REA as `OK`. The menu PTY run showed frames
`f0`–`f5`, cursor hide/show, 7 cursor-ups, `1.0.3` and
`Created by Mohammed Sayeed`, and wrote `~/.cursor/mcp.json`. The handshake
returned `REAforge 1.0.3` with 17 tools.
Note pnpm blocks lifecycle scripts by default, so the menu was run explicitly.

**3–4. POSIX installer.** `install.sh` downloaded the local archive, selected
the prebuilt `dist`, installed 96 production packages with
`npm ci --omit=dev --omit=optional`, linked the three commands and printed:

```text
\||/  REAforge installer
      Created by Mohammed Sayeed
...
  Version    1.0.3
  Action     Install
  Node       24.22.1 · npm 11.19.1
  • Using prebuilt dist from the archive
  \||/  REAforge 1.0.3 installed
```

The PTY capture contained animation frames `f0`–`f5`, 7 cursor-up escapes
(`ESC[11A`) and the final banner. The re-run against the same directories
redirected to a file produced 1,426 bytes with zero ESC bytes, a single static
frame, `Action Update`, `Version 1.0.3` and `REAforge 1.0.3 installed`; the
installed `doctor` still passed. Both runs used `--no-connect`, so the
post-install client menu was not opened in this row (the menu was exercised
through rows 1, 2 and 7).

**5–6. PowerShell installer.** The Linux `pwsh` 7.7.1 run downloaded the local
ZIP from a localhost HTTP server, selected prebuilt `dist`, ran the pinned
production install, wrote `reaforge.cmd`, `reaforge-combined.cmd` and
`reaforge-connect.cmd` to the test bin directory, and printed the dragon
banner with `Version 1.0.3`, `Action Install`, `Created by Mohammed Sayeed`
and `REAforge 1.0.3 installed`. The PTY capture contained frames `f0`–`f5`,
7 cursor-ups and cursor hide/show. The non-TTY run with
`REAFORGE_NO_ANIMATION=1 CI=1` produced 1,302 bytes with zero ESC bytes and
only the static frame. Both installed trees passed `doctor` and the handshake.
The `.cmd` wrappers are Windows command files; they were written on Linux but
cannot be executed natively here.

**7. Menu static fallback.** With stdin/stdout redirected, `node
scripts/connect.mjs menu` printed the static frame and usage hint regardless
of `REAFORGE_NO_ANIMATION` or `--no-tui`, exited 0, and emitted zero ESC bytes.
In a PTY the animated menu is covered by rows 1 and 2.

**8. npm 12 registry.** Run non-interactively with npm 12.2.3 on host Node
26.13.1, `--install-strategy=shallow` and `--ignore-scripts` (lifecycle script
skipped by the harness), `npm install -g ... reaforge-mcp@1.0.3` printed
`added 135 packages in 4m`. The prefix contained `reaforge`,
`reaforge-combined` and `reaforge-connect` symlinks. `doctor` (run with host
Node 26.13.1) reported Node, build and REA as `OK`, and the handshake returned
`REAforge 1.0.3` with 17 tools. `docs/INSTALL.md` recommends running
`reaforge-connect menu` when scripts are skipped. Attempts with
`--allow-scripts=reaforge-mcp` are listed below.

**9. POSIX one-line installer (live raw script).** The command fetched
`scripts/install.sh` from `raw.githubusercontent.com/.../main` and ran it with
`--no-connect` against `--ref main`. The installer printed the dragon TUI
(`\||/ REAforge installer`, `Created by Mohammed Sayeed`), used the prebuilt
`dist` from the live source archive, and finished with `Version 1.0.3`,
`Action Install`, `Source Mohammedsayeed-builder/REAforge@main` and
`\||/ REAforge 1.0.3 installed`. The PTY capture was 193,657 bytes with 7
cursor-up escapes and 3 fire-breath frames, and wrote `reaforge`,
`reaforge-combined` and `reaforge-connect` wrappers. `doctor` reported Node,
build and REA as `OK`; the handshake returned `REAforge 1.0.3` with 17 tools.

**10. Bun GitHub spec.** `bun add -g
github:Mohammedsayeed-builder/REAforge#v1.0.3` installed 132 packages in 81 s
on Bun 1.4.5 and printed `Blocked 2 postinstalls`. The three bin links were
written. `doctor` reported Node, build and REA as `OK`. `reaforge-connect menu`
in a PTY showed animation frames `f0`–`f5`, 7 cursor-ups, `1.0.3` and
`Created by Mohammed Sayeed`, and wrote `~/.cursor/mcp.json`. The handshake
returned `REAforge 1.0.3` with 17 tools.

**11. Release archive.** The workflow run for tag `v1.0.3` succeeded and
published `REAforge-v1.0.3.tar.gz` with a `.sha256` sidecar. The downloaded
archive matched SHA-256
`b78e14017610d77c345049decfe7fe2ab82922e7214d71d3106c1f1211c9f8a7`, contained
`package.json` version `1.0.3`, the demo video and all 8 dragon frames in each
of the three scripts. After extraction, `npm ci --omit=dev --omit=optional`
installed 96 packages in 884 s. `doctor` reported Node, build and REA as `OK`,
and the handshake returned `REAforge 1.0.3` with 17 tools.

**12–13. Tests.** `npm test` passed 101 tests in 15 files, including the
`install-animation` tests (8 frames in every script, each 11 lines high and at
most 52 columns wide, frame 0 equals frame 7, 7-state cycle, static guards
present) and the version identity tests. `npm run test:integration` passed
26 tests in 4 files in 290.38 s with real JADX 0.8.0, Apktool 3.0.3 and the
ApiDemos fixture.

## Executed, but NOT completed live for 1.0.3

| Method | Exact command shape | Observed |
| --- | --- | --- |
| npm 12 registry with lifecycle scripts | `npm install -g --prefix DIR --install-strategy=shallow --allow-scripts=reaforge-mcp --omit=dev --omit=optional reaforge-mcp@1.0.3` (PTY and redirected, with `--prefer-offline`) | **Not completed.** Three PTY attempts ended without an install (290 s rc 153; 1,014 s and 7,057 s timeout rc 124), and a redirected attempt was killed after 2,084 s with no installed server (`connect_missing`). No menu output was captured; test dirs removed. The identical install with `--ignore-scripts` passed (row 8), and the menu itself passed in rows 1, 2 and 7. |
| npx, npm registry (npm 11) | `npx -y -p reaforge-mcp@1.0.3 reaforge-connect doctor` | **Not completed.** Killed after 720 s (rc 137) with an empty/incomplete `_npx` package directory and no doctor output. `_npx` cache removed. |
| pnpm dlx, npm registry | `pnpm dlx --package=reaforge-mcp@1.0.3 reaforge-connect doctor` | **Timed out** after 881 s with empty stdout, although stderr showed `Packages: +132` and `postinstall: Done`. Running `node <dlx cache>/reaforge-mcp/scripts/connect.mjs doctor` manually reported Node/build/REA `OK`, and the cached server answered `REAforge 1.0.3` with 17 tools. |
| Homebrew published shorthand | `brew install Mohammedsayeed-builder/reaforge/reaforge` | Not executed: the tap repository is not published. The formula itself passed via a local tap for 1.0.1 (below). |
| Native Windows `.cmd` / PowerShell console | `install.ps1` in `cmd.exe`/Windows PowerShell | Not executed. Only Linux `pwsh` 7.7.1 was available. |

The npm 12 scripted-install and npx stalls are host/npm behavior on this
ARM64 proot machine: the same package tree installed and passed
`doctor`/handshake with npm 12 (`--ignore-scripts`), Bun, pnpm, the POSIX
installer and the PowerShell installer, and both npm 12 and npx passed for
1.0.1 on the same host earlier (the dependency tree is unchanged;
`package-lock.json` differs only in name/version). No live claim is made for
the npm 12 `--allow-scripts` menu path or npx registry commands against 1.0.3
here; use `--ignore-scripts` followed by `reaforge-connect menu`, or another
method above. See [INSTALL.md](INSTALL.md#troubleshooting).

**pnpm multi-binary note.** `reaforge-mcp` exposes three binaries
(`reaforge`, `reaforge-combined`, `reaforge-connect`), so the bare form
`pnpm dlx reaforge-mcp` fails with pnpm's `Could not determine executable to
run ... has multiple binaries` error. The documented form names the package
and binary: `pnpm dlx --package=reaforge-mcp reaforge-connect doctor`.

## Earlier live verification for 1.0.1

The 1.0.1 matrix (package name `reaforge@1.0.1`, commit `f87bf35`) is kept
here because those paths were executed then and have not been re-run against
1.0.3. They share the same installer/analysis code paths apart from the
package name, version and dragon animation.

| # | Method | Exact command shape | Result |
| --- | --- | --- | --- |
| 10 | POSIX one-line (remote) | `curl -fsSL .../scripts/install.sh \| bash -s -- --home DIR --bin-dir DIR` | PASS (menu registered Cursor; `EXIT:0`; 17 tools) |
| 11 | POSIX re-run / update | same command twice against the same directories | PASS (`Action Update`; menu; `EXIT:0`) |
| 12 | PowerShell | `pwsh -File scripts/install.ps1 -InstallDir DIR -BinDir DIR -NoLink` with local ZIP URL | PASS (dragon TUI, `EXIT:0`, doctor OK, 17 tools; Linux `pwsh`) |
| 13 | npm 12, GitHub spec | `npm install -g --allow-git=all --install-strategy=shallow --omit=optional github:Mohammedsayeed-builder/REAforge` | PASS (135 packages, 29 min, doctor, 17 tools) |
| 14 | npm 11, GitHub spec | `npm install -g github:Mohammedsayeed-builder/REAforge` | FAIL (npm 11 symlink into deleted cache clone; documented) |
| 15 | npx, GitHub spec | `npx -y --allow-git=all --install-strategy=shallow -p github:Mohammedsayeed-builder/REAforge reaforge-connect doctor` | PASS (doctor, 17 tools) |
| 16 | Bun, GitHub spec | `bun add -g github:Mohammedsayeed-builder/REAforge` | PASS (132 packages, 79 s; 2 postinstalls blocked; manual menu wrote Cursor config; 17 tools) |
| 17 | pnpm, GitHub spec | `pnpm add -g github:Mohammedsayeed-builder/REAforge` | PASS (doctor, 17 tools, menu wrote Cursor config) |
| 18 | git clone | `git clone` + `npm ci` + `npm run build` | PASS (171 packages, `tsc` build, doctor, 17 tools) |
| 19 | Release archive | `REAforge-v1.0.1.tar.gz` + SHA-256 check + `npm ci --omit=dev --omit=optional` | PASS (SHA-256 OK, 96 packages, doctor, 17 tools) |
| 20 | npm 11 tarball | `npm install -g --prefix DIR --allow-scripts=file:... /path/reaforge-1.0.1.tgz` | PASS (menu, doctor, 17 tools) |
| 21 | npm 12 tarball | same with npm 12 and `--install-strategy=shallow` | PASS (135 packages, menu wrote Cursor config, doctor, 17 tools) |
| 22 | npm 12 registry | `npm install -g --prefix DIR --install-strategy=shallow --allow-scripts=reaforge --omit=dev --omit=optional reaforge` | PASS (`1.0.1`, 135 packages, 4 min, menu wrote Cursor config, doctor, 17 tools) |
| 23 | npx registry | `npx -y -p reaforge reaforge-connect doctor`; `npx -y reaforge` | PASS (doctor OK, 17 tools; no menu for one-off; cache deleted) |
| 24 | Bun registry | `bun add -g reaforge`; `bunx reaforge`; `bunx --package reaforge reaforge-connect doctor` | PASS (`1.0.1`, 132 packages, 46 s; 2 postinstalls blocked; manual menu wrote Cursor config; 17 tools; removed) |
| 25 | pnpm registry | `pnpm add -g reaforge`; `reaforge-connect menu`; `pnpm dlx reaforge` | PASS (`1.0.1`, 132 packages, 68 s; builds blocked; menu wrote Cursor config; 17 tools; dlx 88 s; removed) |
| 26 | Homebrew local tap | `brew install --build-from-source local/reaforge/reaforge`; `brew test local/reaforge/reaforge` | PASS (`1.0.1`, doctor OK, 17 tools, `brew test` passed; formula removed; published shorthand untested) |

**Earlier notes.** The npm 12 GitHub-spec install took `--allow-git=all`
(npm 12 blocks git dependencies by default). npm 11's GitHub-spec failure was
a broken symlink into the deleted npm cache temp clone, not a REAforge build
failure. Homebrew 7.0.21 required `HOMEBREW_NO_SANDBOX_LINUX=1` in this proot
host. The 1.0.1 registry package was published to
`https://registry.npmjs.org/reaforge` after the first publish's temporary
`0.0.0-stage` placeholder was promoted to `1.0.1`. The name was changed to
`reaforge-mcp` for the 1.0.3 line.

## Installer TUI and animation checks

- Each script embeds the same 8 ASCII dragon frames; every frame is 11 lines
  high and at most 52 columns wide with version `1.0.3`. Frame 0 equals frame
  7, giving a 7-state cycle with a static start/end frame.
- `scripts/install.sh`: animates only when stdout is a TTY, `--no-tui` /
  `REAFORGE_NO_TUI=1` is absent, `NO_COLOR` is unset, `TERM` is not `dumb`, and
  `REAFORGE_NO_ANIMATION` is not `1`; `CI` skips the post-install menu.
- `scripts/install.ps1`: animates only when output is not redirected, `CI` is
  not set, `TERM` is not `dumb`, and `REAFORGE_NO_ANIMATION` is not `1`.
- `scripts/connect.mjs menu`: animates only on an interactive colour TTY with
  no `--no-tui`, no `NO_COLOR`, `TERM` not `dumb`, no `CI`, and
  `REAFORGE_NO_ANIMATION` not `1`.
- Verified PTY captures: POSIX installer, PowerShell installer, Bun menu,
  pnpm menu. Verified static captures: non-TTY POSIX update (0 ESC bytes),
  non-TTY PowerShell install with `REAFORGE_NO_ANIMATION=1 CI=1` (0 ESC
  bytes), non-TTY menu with and without `--no-tui` and
  `REAFORGE_NO_ANIMATION=1` (0 ESC bytes).

## Client registration (1.0.1 check)

With `HOME` and the working directory redirected to temporary folders,
`reaforge-connect install` wrote a `reaforge` entry for all nine supported
clients:

| Client | File written |
| --- | --- |
| OpenCode | `~/.config/opencode/opencode.json` (`mcp.servers`) |
| Claude Code | `~/.claude.json` via `claude mcp add --scope user` |
| Cursor | `~/.cursor/mcp.json` |
| Codex CLI | `~/.codex/config.toml` |
| Gemini CLI | `~/.gemini/settings.json` |
| Windsurf | `~/.codeium/windsurf/mcp_config.json` |
| Claude Desktop | `~/.config/Claude/claude_desktop_config.json` |
| VS Code / Copilot | `.mcp.json` |
| VS Code editor-managed | `.vscode/mcp.json` |

All files contained the Node path and the installed `reader-main.js` path. No
client UI was launched. For 1.0.3, Cursor registration was written by the Bun
and pnpm menu runs.

## Cleanup

Every test install directory, `HOME`, bin directory, npm `_npx` cache, pnpm
home/store/XDG directory, Bun home/cache and test log directory was deleted
after its run (`npm_test_dirs_removed`, `bun_test_dirs_removed`,
`pnpm_test_dirs_removed`, `posix_test_dirs_removed`, `ps_test_dirs_removed`,
`ps_static_test_dirs_removed`, `bun_github_test_dirs_removed`,
`live_posix_test_dirs_removed`, `release_test_dirs_removed`). A final check
found no `reaforge`, `reaforge-connect` or `reaforge-combined` binaries
outside the source checkout and no remaining `live-*` or `reg*` test
directories under `/tmp/opencode`.

## Not verified

- npm 12 registry installs with `--allow-scripts=reaforge-mcp` (post-install
  menu) and npx registry installs for `reaforge-mcp@1.0.3`: timed out on this
  host (see above). The same package tree passed with npm 12
  (`--ignore-scripts`), Bun, pnpm, the POSIX installer and the PowerShell
  installer; the menu itself passed in PTY runs. No live claim is made for
  those two scripted npm paths against 1.0.3.
- The front-end completion of `pnpm dlx ...` for 1.0.3 (timed out after
  postinstall); the dlx-cached tree itself passed `doctor` and the handshake.
- npm/pnpm GitHub-spec, `git clone` + build, and Homebrew formula installs for
  1.0.3 (only executed for 1.0.1; the Bun GitHub-spec tag install and the
  release archive passed for 1.0.3 as rows 10–11).
- Native Windows `cmd.exe` execution of generated `.cmd` wrappers.
- Native macOS execution.
- The published tap shorthand `brew install
  Mohammedsayeed-builder/reaforge/reaforge` (the formula passed through a local
  tap for 1.0.1).
- A live MCP client session in a GUI; only stdio handshakes and config files.
