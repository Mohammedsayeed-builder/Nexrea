# REAforge detailed demo video

**File:** [`demo.mp4`](demo.mp4) · **Poster:** [`demo-poster.png`](demo-poster.png)
**Length:** 96 seconds · 1280×720 · 20 fps · H.264 + AAC stereo
**Audio:** original synthwave beat (84 BPM, 96 s) plus generated sound effects —
no third-party samples and no voice-over. The visuals are on-screen captions.

The earlier 30-second silent quickstart remains in
[`quickstart.mp4`](quickstart.mp4) with [`quickstart.gif`](quickstart.gif) and
[`quickstart-poster.png`](quickstart-poster.png).

## What the video covers

| Time | Scene | Content |
| --- | --- | --- |
| 0:00–0:04 | Title | REAforge — static APK understanding over MCP; 17 reader tools, 302 combined tools, REA 7.1.0, v1.0.3. |
| 0:04–0:13 | 01 What REAforge does | Collect → project → explain; evidence fidelity; MCP client → REAforge → REA 7.1.0 → JADX/Apktool architecture. |
| 0:13–0:26 | 02 How it scans an APK | Admit (absolute `.apk`, regular file, ≤ 4 GiB, ZIP magic, SHA-256) → connect to REA (catalog + contracts, fail closed) → collect statically (package, components, signatures, inventory, graph, Flutter; deep adds resources + JNI) → preserve Evidence (`ev_…` IDs, tool, digest, limitations, integrity) → project and report (summary-first pages, findings, feature candidates, graph, JSON/Markdown mode `0600` + SHA-256). Shows the `quick` and `deep` budgets and the 12-step plan. |
| 0:26–0:39 | 03 Install it | Animated 8-frame dragon TUI in the terminal, `Created by Mohammed Sayeed`, progress lines, installed 1.0.3; notes the animated/static TTY rules; lists PowerShell, npm (`reaforge-mcp`), Bun, pnpm, Homebrew, git and release archive methods. |
| 0:39–0:50 | 04 Connect your client | `reaforge-connect doctor`, installs for OpenCode, Claude Code and Cursor; 9 supported clients with their config destinations; `menu`, `list` and `print json`. |
| 0:50–1:03 | 05 Use it on an APK | Example OpenCode session asking for a static analysis: `reaforge_capabilities` → `reaforge_analyze` → `reaforge_summary` → `reaforge_components` → `reaforge_evidence` → `reaforge_findings` → `reaforge_report`. Example ApiDemos run metrics: 355 components, 13 DEX entries, 967 strings, 0 unresolved Evidence IDs, report mode `0600`. |
| 1:03–1:14 | 06 17 reader tools → 302 combined | All 17 `reaforge_*` tool names with one-line purposes; 285 upstream REA tools proxied byte-for-byte; `reaforge-combined` = 302 tools with fail-closed collision handling. |
| 1:14–1:23 | 07 Evidence and safety | Fact / derivation / hypothesis / unknown labels; chain of custody; static-only checks; "supported ≠ running". |
| 1:23–1:29 | 08 Verified, not claimed | 101/101 unit tests in 15 files, 26/26 JADX + Apktool integration tests, Node 22 + 24 CI matrix, 17/302 tool handshake, `reaforge-mcp@1.0.3` on npm, dragon animation PTY/CI checks, plus the honest boundary statement. |
| 1:29–1:36 | Outro | Copy-paste install, connect and menu commands; repository URL; audio/voice-over disclosure; MIT license. |

## The 17 static reader tools

| Tool | Purpose |
| --- | --- |
| `reaforge_capabilities` | REA identity, 285-tool count, contract compatibility, schema fingerprints, provider readiness. |
| `reaforge_list_analyses` | List persisted analyses, newest first. |
| `reaforge_analyze` | Admit an APK and run a bounded `quick` or `deep` static analysis. |
| `reaforge_summary` | Compact dossier overview: target digest, coverage, counts, top findings, limits. |
| `reaforge_components` | Page components with exported state, permissions, authorities, filters. |
| `reaforge_findings` | Page labelled findings with confidence, priority and Evidence refs. |
| `reaforge_features` | Page feature investigations and candidate classes/methods. |
| `reaforge_evidence` | Page/filter the Evidence index and inspect integrity counters. |
| `reaforge_graph` | Page the static provenance graph (independent nodes/edges paging). |
| `reaforge_classes` | List only classes/methods explicitly inspected in this analysis. |
| `reaforge_inspect_class` | Inspect one exact class through REA. |
| `reaforge_inspect_method` | Decompile one method overload; persist a bounded excerpt. |
| `reaforge_trace_references` | Trace incoming static references to a class or method. |
| `reaforge_trace_workflow` | Build a bounded reverse reference chain toward callers. |
| `reaforge_investigate_feature` | Run another bounded feature question against an existing analysis. |
| `reaforge_search` | Search top-level class names (name discovery only). |
| `reaforge_report` | Return overview, or write a complete JSON/Markdown dossier (`0600`). |

`reaforge-combined` exposes 285 upstream REA tools plus these 17 = **302**.

## Audio and sound effects

The soundtrack was synthesized from scratch in Python for this demo and muxed
into the MP4 as 48 kHz stereo AAC:

- **Music:** 96-second, 84 BPM synthwave bed (kick, snare, hi-hats, bass,
  plucked arpeggio, pad chords; A minor progression), fade-in/fade-out,
  loudness-normalized.
- **Scene whooshes:** swept filtered-noise + soft tone at all nine scene
  boundaries.
- **Keyboard ticks:** short clicks under the install and connect commands.
- **Dragon fire breaths:** filtered-noise + rumble + crackle bursts timed to
  the three cycles of the animated dragon in the install scene.
- **Chimes / blips:** ascending tones on install completion, client
  registrations, `reaforge_report`, verification cards and the final outro
  chord.
- **Disclosure:** no third-party audio and no narration; all information is
  captioned on screen.

## Reproducing/editing

The video was rendered frame-by-frame from SVG (Pango/Cairo via
`rsvg-convert`) at 20 fps (1,920 frames) and encoded with `ffmpeg`
(`libx264`, CRF 20, `+faststart`, AAC 160 kb/s). The animated dragon uses the
same eight ASCII frames embedded in `scripts/install.sh`, `scripts/install.ps1`
and `scripts/connect.mjs`. To change the facts in the video, update
`README.md`, the verification matrix and the renderer, then re-render and
re-mux. The demo files in this directory are the source of record for what
was actually published with v1.0.3.
