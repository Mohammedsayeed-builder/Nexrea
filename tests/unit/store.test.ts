import { mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { AnalysisStore } from "../../src/analysis/store.js";
import type { ReaderConfig } from "../../src/config.js";
import { ReaderError } from "../../src/errors.js";
import { record } from "./fixtures.js";

const directories: string[] = [];

async function temporaryConfig(): Promise<ReaderConfig> {
  const directory = await mkdtemp(join(tmpdir(), "reaforge-store-"));
  directories.push(directory);
  return {
    stateDir: join(directory, "state"),
    reportsDir: join(directory, "reports"),
    reaCommand: process.execPath,
    reaArgs: ["mcp"],
    reaCwd: null,
    reaEnv: {},
    reaTimeoutMs: 1_000,
    maxOutputChars: 24_000,
    maxStoredEvidence: 100,
    maxGraphNodes: 100,
    maxGraphEdges: 100,
  };
}

afterEach(async () => {
  const { rm } = await import("node:fs/promises");
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

describe("AnalysisStore", () => {
  it("persists and reloads a record from disk with mode 0600", async () => {
    const config = await temporaryConfig();
    const store = new AnalysisStore({ config });
    const input = record();
    await store.save(input);

    const path = join(config.stateDir, `${input.analysis_id}.json`);
    expect((await stat(path)).mode & 0o777).toBe(0o600);
    expect(JSON.parse(await readFile(path, "utf8"))).toMatchObject({
      analysis_id: input.analysis_id,
      status: "complete",
    });

    const reloaded = new AnalysisStore({ config });
    const loaded = await reloaded.get(input.analysis_id);
    expect(loaded.analysis_id).toBe(input.analysis_id);
    expect(loaded.apk.sha256).toBe(input.apk.sha256);
    expect(loaded.evidence).toHaveLength(1);
  });

  it("lists newest-updated records and ignores corrupt files", async () => {
    const config = await temporaryConfig();
    const store = new AnalysisStore({ config });
    const older = record({
      analysis_id: "reaforge_00000000000000000000000000000001",
      updated_at: "2026-01-01T00:00:00.000Z",
    });
    const newer = record({
      analysis_id: "reaforge_00000000000000000000000000000002",
      updated_at: "2026-02-01T00:00:00.000Z",
    });
    await store.save(older);
    await store.save(newer);
    await writeFile(join(config.stateDir, "reaforge_00000000000000000000000000000003.json"), "{not json");

    const listed = await new AnalysisStore({ config }).list(10);
    expect(listed.map((item) => item.analysis_id)).toEqual([
      newer.analysis_id,
      older.analysis_id,
    ]);
    expect(await new AnalysisStore({ config }).has(older.analysis_id)).toBe(true);
    expect(
      await new AnalysisStore({ config }).has("reaforge_00000000000000000000000000000009"),
    ).toBe(false);
  });

  it("rejects path traversal and invalid ids before touching the filesystem", async () => {
    const config = await temporaryConfig();
    const store = new AnalysisStore({ config });
    for (const id of ["../etc/passwd", "reaforge_short", "reaforge_../../x", "reaforge_" + "z".repeat(32)]) {
      await expect(store.get(id)).rejects.toMatchObject({
        code: "READER_ANALYSIS_NOT_FOUND",
      });
      expect(await store.has(id)).toBe(false);
    }
    await expect(
      store.save(record({ analysis_id: "../escape" as never })),
    ).rejects.toMatchObject({ code: "READER_STATE_ERROR" });
  });

  it("wraps corrupt but correctly named records in READER_ANALYSIS_NOT_FOUND", async () => {
    const config = await temporaryConfig();
    const store = new AnalysisStore({ config });
    await store.ensureDirectories();
    const id = "reaforge_00000000000000000000000000000004";
    await writeFile(join(config.stateDir, `${id}.json`), JSON.stringify({ analysis_id: "other" }));
    await expect(store.get(id)).rejects.toThrowError(ReaderError);
    await expect(store.get(id)).rejects.toMatchObject({ code: "READER_ANALYSIS_NOT_FOUND" });
  });
});
