import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

const installSh = read("scripts/install.sh");
const installPs1 = read("scripts/install.ps1");
const connectMjs = read("scripts/connect.mjs");

const installers = [
  ["scripts/install.sh", installSh],
  ["scripts/install.ps1", installPs1],
  ["scripts/connect.mjs", connectMjs],
] as const;

function frameTexts(source: string, pattern: RegExp): string[] {
  return [...source.matchAll(pattern)].map((match) => match[1]);
}

describe("installer dragon animation", () => {
  it.each(installers)("%s embeds all 8 dragon frames", (_name, source) => {
    expect(source).toMatch(/dragon_?frames/iu);
    expect(source.match(/REAforge __VERSION__/gu)).toHaveLength(8);
    expect(source).toContain("Static Android analysis for MCP");
    expect(source).toContain("Created by Mohammed Sayeed");
  });

  it("keeps every frame at the same 11-line height and 52-column width", () => {
    const frames = frameTexts(installSh, /\n'([^']*REAforge __VERSION__[^']*)'/gu);
    expect(frames).toHaveLength(8);
    for (const frame of frames) {
      const lines = frame.split("\n");
      expect(lines).toHaveLength(11);
      expect(lines[0]).toContain("REAforge __VERSION__");
      expect(lines[1]).toContain("Static Android analysis for MCP");
      expect(lines[10]).toContain("\\______(_______;;; __;;;");
      for (const line of lines) {
        expect(line.replaceAll("__VERSION__", "1.0.3").length).toBeLessThanOrEqual(52);
      }
    }
    expect(frames[0]).toBe(frames[7]);
    expect(new Set(frames).size).toBe(7);
  });

  it("keeps every PowerShell frame at the same 11-line height and 52-column width", () => {
    const frames = frameTexts(installPs1, /@'\r?\n([\s\S]*?)\r?\n'@/gu).filter((frame) =>
      frame.includes("REAforge __VERSION__"),
    );
    expect(frames).toHaveLength(8);
    for (const frame of frames) {
      const lines = frame.split(/\r?\n/u);
      expect(lines).toHaveLength(11);
      expect(lines[0]).toContain("REAforge __VERSION__");
      expect(lines[1]).toContain("Static Android analysis for MCP");
      expect(lines[10]).toContain("\\______(_______;;; __;;;");
      for (const line of lines) {
        expect(line.replaceAll("__VERSION__", "1.0.3").length).toBeLessThanOrEqual(52);
      }
    }
    expect(frames[0]).toBe(frames[7]);
    expect(new Set(frames).size).toBe(7);
  });

  it("keeps every JavaScript menu frame at the same 11-line height and 52-column width", () => {
    const frames = frameTexts(connectMjs, /`([^`]*REAforge __VERSION__[^`]*)`/gu);
    expect(frames).toHaveLength(8);
    for (const frame of frames) {
      const lines = frame.split("\n");
      expect(lines).toHaveLength(11);
      expect(lines[0]).toContain("REAforge __VERSION__");
      expect(lines[1]).toContain("Static Android analysis for MCP");
      expect(lines[10]).toContain("\\______(_______;;; __;;;");
      for (const line of lines) {
        const rendered = line.replaceAll("__VERSION__", "1.0.3").replaceAll("\\\\", "\\");
        expect(rendered.length).toBeLessThanOrEqual(52);
      }
    }
    expect(frames[0]).toBe(frames[7]);
    expect(new Set(frames).size).toBe(7);
  });

  it("has a 7-state animation cycle with static start/end frames", () => {
    for (const [, source] of installers) {
      expect(source).toContain("REAFORGE_NO_ANIMATION");
    }
    expect(installSh).toContain("[ -t 1 ]");
    expect(installSh).toContain("NO_COLOR");
    expect(installSh).toContain('"${TERM:-dumb}" != "dumb"');
    expect(installPs1).toContain("[Console]::IsOutputRedirected");
    expect(installPs1).toContain("$env:CI");
    expect(installPs1).toContain("$env:TERM -ne \"dumb\"");
    expect(connectMjs).toContain("isatty(outputFd)");
    expect(connectMjs).toContain("process.env.TERM !== \"dumb\"");
    expect(connectMjs).toContain("process.env.NO_COLOR === undefined");
  });
});
