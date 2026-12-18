# Nexrea website

The marketing site for **Nexrea 2.0.0** — static, evidence-led APK understanding
over MCP. It is a static, dependency-light site with a procedural Three.js hero,
self-hosted fonts, and content limited to verified project facts.

**Live:** <https://mohammedsayeed-builder.github.io/Nexrea/>

## Art direction

**Obsidian forensic lab.** Graphite surfaces, phosphor mint `#7CF5CF`, signal
amber `#FFB26B`, Geist + Geist Mono, a fine instrument grid and a procedural
evidence artifact: an APK slab etched with a technical dossier, mint evidence
packets travelling along provenance curves into an amber/mint graph.

The 3D scene is generated at runtime — no stock renders, no external textures.
The fallback still and Open Graph cover are rendered from that same scene.

## Stack

- **Three.js 0.187** for the hero scene, with bloom on capable GPUs and a
  lightweight path for software renderers / low-memory devices.
- **esbuild 0.28** for the ESM bundle, code-split so the 3D chunk loads after
  the page is usable.
- **No framework, no runtime dependencies.** Plain HTML, CSS and ES modules.
- Self-hosted **Geist / Geist Mono** (SIL OFL, licenses in `public/fonts/`).

## Structure

```text
website/
  src/
    index.html        page content and metadata
    styles.css        design system, layout, responsive and reduced-motion rules
    js/main.js        UI: nav, copy, tabs, filters, video, lazy scene boot
    js/scene.js       procedural Three.js artifact + provenance graph
  public/
    favicon.svg
    robots.txt
    sitemap.xml
    site.webmanifest
    fonts/            self-hosted woff2 + OFL licenses
    media/            hero-fallback.png, og-cover.png (generated)
  scripts/
    build.mjs         production build into dist/
    serve.mjs         zero-dependency preview server
    verify.mjs        post-build checks (assets, refs, branding, budgets)
    media.mjs         regenerates hero-fallback.png + og-cover.png
    media/            offline render harness for the 3D still and OG cover
```

## Commands

Requires Node **22.12+** (verified with Node 24.22.1).

```bash
cd website
npm ci
npm run build      # -> website/dist
npm run verify     # post-build checks
npm run preview    # http://127.0.0.1:4173/
```

`npm run build` copies `docs/demo.mp4` and `docs/demo-poster.png` from the
repository root, so those files remain the single source of truth for the demo.

### Regenerating the static media

```bash
npm run media
```

This renders the actual WebGL scene to `public/media/hero-fallback.png`
(1280×900) and composes `public/media/og-cover.png` (1200×630). On headless
Linux it uses Chromium under `xvfb-run` with Mesa software GL, because
Chromium's SwiftShader WebGL path is unreliable inside restricted containers.
Install `chromium`, `xvfb`, `libegl1`, `libegl-mesa0`, `libgl1-mesa-dri` and
`libgles2` first. The build itself never needs a browser.

## Deployment

`.github/workflows/pages.yml` builds and verifies the site on every push that
touches `website/`, then publishes `website/dist` to GitHub Pages. The site is a
project page, so all asset URLs are relative (`./assets/...`); the canonical URL
is `https://mohammedsayeed-builder.github.io/Nexrea/`.

To deploy manually, run `npm run build` and publish the contents of
`website/dist/` to any static host. `dist/.nojekyll` is written for GitHub
Pages.

## Content rules

- Only verified project facts: 17 reader tools, 302 combined tools (285 upstream
  + 17), REA `7.1.0`, the tested JADX/Apktool versions, the 101 unit / 26
  integration test run, and the documented limits.
- No invented benchmarks, endorsements, download counts or security claims.
- Every capability links back to the repository, release, install matrix or
  completion report.
- The static-only guarantee applies to `nexrea_*` tools; combined mode exposes
  upstream REA tools unchanged, and the site says so.

## Accessibility & performance

- Keyboard-operable tabs, tool filters and scene controls; visible focus.
- `prefers-reduced-motion` renders a still frame and disables animation.
- Responsive from small phones through wide desktop layouts.
- Scene rendering pauses when off-screen or when the tab is hidden.
- No analytics, no third-party requests, no cookies.
