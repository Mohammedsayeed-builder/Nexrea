#!/usr/bin/env node
/**
 * Post-build verification for website/dist.
 * Fails the process on missing assets, broken local references, stale brand text,
 * broken structured data or blown size budgets.
 */
import { gzipSync } from "node:zlib";
import { readFile, readdir, stat } from "node:fs/promises";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const dist = join(root, "dist");

const OLD_BRAND = ["rea", "forge"].join("");
const OLD_BRAND_RE = new RegExp(OLD_BRAND, "i");

const failures = [];
const notes = [];
let checks = 0;

function check(condition, message) {
  checks += 1;
  if (!condition) failures.push(message);
}

async function exists(path) {
  try {
    const info = await stat(path);
    return info.isFile();
  } catch {
    return false;
  }
}

function pngSize(buffer) {
  if (buffer.length < 24 || buffer.toString("ascii", 1, 4) !== "PNG") return null;
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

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

async function main() {
  const indexPath = join(dist, "index.html");
  check(await exists(indexPath), "dist/index.html exists");
  if (!(await exists(indexPath))) {
    report();
    return;
  }

  const html = await readFile(indexPath, "utf8");

  /* Placeholders & branding ------------------------------------------------ */
  check(!html.includes("<!--ASSET_"), "HTML asset placeholders are resolved");
  check(!OLD_BRAND_RE.test(html), "No stale pre-rebrand name in index.html");
  check(html.includes('rel="canonical" href="https://mohammedsayeed-builder.github.io/Nexrea/"'), "Canonical URL present");
  check(html.includes('property="og:image" content="https://mohammedsayeed-builder.github.io/Nexrea/media/og-cover.png"'), "Open Graph image present");
  check(html.includes('name="twitter:card" content="summary_large_image"'), "Twitter card present");
  check(html.includes('type="application/ld+json"'), "JSON-LD structured data present");

  /* Structured data -------------------------------------------------------- */
  const ldMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  check(Boolean(ldMatch), "JSON-LD script is parseable markup");
  if (ldMatch) {
    try {
      const data = JSON.parse(ldMatch[1]);
      check(data.name === "Nexrea", "JSON-LD name is Nexrea");
      check(data.softwareVersion === "2.0.0", "JSON-LD softwareVersion is 2.0.0");
      check(data.codeRepository === "https://github.com/Mohammedsayeed-builder/Nexrea", "JSON-LD codeRepository points at GitHub");
    } catch (error) {
      check(false, `JSON-LD is valid JSON (${error.message})`);
    }
  }

  /* Local references ------------------------------------------------------- */
  const refs = new Set();
  for (const match of html.matchAll(/(?:href|src|poster|content)="(\.\/[^"#?]+)"/g)) {
    refs.add(match[1]);
  }
  for (const match of html.matchAll(/srcset="([^"]+)"/g)) {
    for (const part of match[1].split(",")) refs.add(part.trim().split(/\s+/)[0]);
  }
  for (const ref of refs) {
    const target = join(dist, ref.slice(2));
    check(await exists(target), `Local reference resolves: ${ref}`);
  }
  check(refs.size >= 8, `Found local asset references (${refs.size})`);

  /* Root-absolute paths break GitHub Pages project hosting ------------- */
  for (const match of html.matchAll(/(?:href|src)="(\/(?!\/)[^"]*)"/g)) {
    notes.push(`Root-absolute reference (review for subpath hosting): ${match[1]}`);
  }

  /* Asset placeholders resolved to real hashed files ----------------------- */
  const cssRef = html.match(/<link rel="stylesheet" href="(\.\/assets\/styles-[A-Za-z0-9]+\.css)"/);
  const jsRef = html.match(/<script type="module" src="(\.\/assets\/main-[A-Za-z0-9]+\.js)"/);
  check(Boolean(cssRef), "Hashed CSS bundle referenced");
  check(Boolean(jsRef), "Hashed JS bundle referenced");

  if (cssRef) {
    const css = await readFile(join(dist, cssRef[1].slice(2)), "utf8");
    check(!OLD_BRAND_RE.test(css), "No stale pre-rebrand name in CSS bundle");
    check(css.includes("../fonts/geist-latin.woff2"), "Bundled CSS keeps font URL relative");
  }
  if (jsRef) {
    const jsPath = join(dist, jsRef[1].slice(2));
    const js = await readFile(jsPath, "utf8");
    check(!OLD_BRAND_RE.test(js), "No stale pre-rebrand name in JS bundle");
    const gzipBytes = gzipSync(Buffer.from(js)).length;
    check(gzipBytes < 400 * 1024, `Main JS entry gzip size under 400 KiB (actual ${(gzipBytes / 1024).toFixed(1)} KiB)`);
    notes.push(`Main JS gzip: ${(gzipBytes / 1024).toFixed(1)} KiB`);
  }

  /* Required static files -------------------------------------------------- */
  const required = [
    ".nojekyll",
    "robots.txt",
    "sitemap.xml",
    "site.webmanifest",
    "favicon.svg",
    "fonts/geist-latin.woff2",
    "fonts/geist-mono-latin.woff2",
    "fonts/OFL-Geist.txt",
    "fonts/OFL-GeistMono.txt",
    "media/demo.mp4",
    "media/demo-poster.png",
    "media/hero-fallback.png",
    "media/og-cover.png",
  ];
  for (const file of required) {
    check(await exists(join(dist, file)), `Required file present: ${file}`);
  }

  /* PNG dimensions --------------------------------------------------------- */
  const imageSpecs = [
    ["media/hero-fallback.png", 1280, 900],
    ["media/og-cover.png", 1200, 630],
  ];
  for (const [file, width, height] of imageSpecs) {
    const path = join(dist, file);
    if (!(await exists(path))) continue;
    const size = pngSize(await readFile(path));
    check(Boolean(size), `${file} is a PNG`);
    if (size) {
      check(size.width === width && size.height === height, `${file} is ${width}x${height} (actual ${size.width}x${size.height})`);
    }
  }

  /* Media weights ---------------------------------------------------------- */
  const demoInfo = await stat(join(dist, "media/demo.mp4")).catch(() => null);
  check(Boolean(demoInfo) && demoInfo.size > 500 * 1024, "Demo video copied into dist/media");

  /* Manifest & sitemap sanity --------------------------------------------- */
  try {
    const manifest = JSON.parse(await readFile(join(dist, "site.webmanifest"), "utf8"));
    check(manifest.short_name === "Nexrea" && String(manifest.name).startsWith("Nexrea"), "Web manifest names Nexrea");
    check(Array.isArray(manifest.icons) && manifest.icons.length > 0, "Web manifest declares icons");
  } catch (error) {
    check(false, `site.webmanifest is valid JSON (${error.message})`);
  }
  const sitemap = await readFile(join(dist, "sitemap.xml"), "utf8").catch(() => "");
  check(sitemap.includes("https://mohammedsayeed-builder.github.io/Nexrea/"), "Sitemap lists the canonical site URL");

  /* Content safety: no placeholder string leaks in dist text -------------- */
  const files = await walk(dist);
  let totalBytes = 0;
  for (const file of files) {
    const info = await stat(file);
    totalBytes += info.size;
    if ([".html", ".css", ".js", ".svg", ".txt", ".xml", ".webmanifest"].includes(extname(file))) {
      const text = await readFile(file, "utf8");
      check(!OLD_BRAND_RE.test(text), `No stale pre-rebrand name in ${file.slice(dist.length + 1)}`);
      check(!/localhost:\d+/.test(text), `No localhost URL leaked into ${file.slice(dist.length + 1)}`);
    }
  }
  notes.push(`dist total: ${(totalBytes / (1024 * 1024)).toFixed(2)} MiB across ${files.length} files`);

  report();
}

function report() {
  for (const note of notes) console.log(`note: ${note}`);
  if (failures.length) {
    console.error(`\nFAILED ${failures.length} of ${checks} checks:`);
    for (const failure of failures) console.error(`  ✗ ${failure}`);
    process.exit(1);
  }
  console.log(`PASS ${checks} checks`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
