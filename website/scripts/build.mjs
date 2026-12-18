#!/usr/bin/env node
/**
 * Production build for the Nexrea marketing site.
 *
 * - Bundles src/js/main.js (+ lazy scene chunk) with esbuild
 * - Minifies src/styles.css with esbuild's CSS transform
 * - Copies public/ assets and the docs demo media
 * - Injects hashed asset references into dist/index.html
 */
import { build, transform } from "esbuild";
import { createHash } from "node:crypto";
import { cp, mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { dirname, extname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const repoRoot = resolve(root, "..");
const src = join(root, "src");
const publicDir = join(root, "public");
const dist = join(root, "dist");
const assetsDir = join(dist, "assets");

const shortHash = (value, length = 8) =>
  createHash("sha256").update(value).digest("hex").slice(0, length);

async function walk(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(full)));
    else if (entry.isFile()) files.push(full);
  }
  return files;
}

function humanSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
}

async function main() {
  await rm(dist, { recursive: true, force: true });
  await mkdir(assetsDir, { recursive: true });

  /* ------------------------------------------------------------------------
     JavaScript bundle (ESM, code-split so the 3D scene loads lazily)
     ------------------------------------------------------------------------ */
  const jsResult = await build({
    absWorkingDir: root,
    entryPoints: { main: "src/js/main.js" },
    outdir: "dist/assets",
    entryNames: "[name]-[hash]",
    chunkNames: "chunks/[name]-[hash]",
    bundle: true,
    splitting: true,
    format: "esm",
    platform: "browser",
    target: ["es2020", "safari15", "chrome100", "firefox100"],
    minify: true,
    legalComments: "none",
    metafile: true,
    logLevel: "warning",
  });

  let mainJs = null;
  const jsOutputs = [];
  for (const [outputPath, info] of Object.entries(jsResult.metafile.outputs)) {
    if (!outputPath.endsWith(".js")) continue;
    jsOutputs.push(outputPath);
    if (info.entryPoint && info.entryPoint.endsWith("src/js/main.js")) mainJs = outputPath;
  }
  if (!mainJs) throw new Error("Could not locate bundled main.js entry output");
  const mainJsRel = "./" + relative(dist, resolve(root, mainJs)).split(sep).join("/");

  /* ------------------------------------------------------------------------
     CSS (transform keeps font URLs relative to dist/assets -> dist/fonts)
     ------------------------------------------------------------------------ */
  const cssSource = await readFile(join(src, "styles.css"), "utf8");
  const cssResult = await transform(cssSource, {
    loader: "css",
    minify: true,
    legalComments: "none",
  });
  const cssHash = shortHash(cssSource);
  const cssName = `styles-${cssHash}.css`;
  await writeFile(join(assetsDir, cssName), cssResult.code, "utf8");
  const cssRel = `./assets/${cssName}`;

  /* ------------------------------------------------------------------------
     HTML
     ------------------------------------------------------------------------ */
  let html = await readFile(join(src, "index.html"), "utf8");
  if (!html.includes("<!--ASSET_CSS-->") || !html.includes("<!--ASSET_JS-->")) {
    throw new Error("index.html is missing ASSET_CSS or ASSET_JS placeholders");
  }
  html = html
    .replace("<!--ASSET_CSS-->", `<link rel="stylesheet" href="${cssRel}">`)
    .replace("<!--ASSET_JS-->", `<script type="module" src="${mainJsRel}"></script>`);
  await writeFile(join(dist, "index.html"), html, "utf8");

  /* ------------------------------------------------------------------------
     Static public files
     ------------------------------------------------------------------------ */
  await cp(publicDir, dist, { recursive: true });

  /* ------------------------------------------------------------------------
     Demo media copied from docs/ (single source of truth)
     ------------------------------------------------------------------------ */
  const mediaDir = join(dist, "media");
  await mkdir(mediaDir, { recursive: true });
  const demoFiles = [
    ["docs/demo.mp4", "demo.mp4"],
    ["docs/demo-poster.png", "demo-poster.png"],
  ];
  for (const [source, target] of demoFiles) {
    const from = join(repoRoot, source);
    try {
      await stat(from);
    } catch {
      throw new Error(`Missing demo media: ${from}`);
    }
    await cp(from, join(mediaDir, target));
  }

  /* GitHub Pages: skip Jekyll processing */
  await writeFile(join(dist, ".nojekyll"), "", "utf8");

  /* ------------------------------------------------------------------------
     Report
     ------------------------------------------------------------------------ */
  const files = await walk(dist);
  let total = 0;
  const rows = [];
  for (const file of files) {
    const size = (await stat(file)).size;
    total += size;
    rows.push({ file: relative(dist, file).split(sep).join("/"), size });
  }
  rows.sort((a, b) => b.size - a.size);
  console.log(`Built ${rows.length} files into dist/ (${humanSize(total)})`);
  for (const row of rows) console.log(`  ${humanSize(row.size).padStart(10)}  ${row.file}`);
  console.log(`  JS entry: ${mainJsRel} (${jsOutputs.length} JS files)`);
  console.log(`  CSS:      ${cssRel}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
