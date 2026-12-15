import { mkdir, readdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { config, type ReaderConfig } from "../config.js";
import { ReaderError, errorMessage } from "../errors.js";
import type { AnalysisRecord } from "./types.js";

const ANALYSIS_ID = /^reaforge_[0-9a-f]{32}$/u;

export class AnalysisStore {
  readonly #config: ReaderConfig;
  readonly #memory = new Map<string, AnalysisRecord>();

  constructor(options: { config?: ReaderConfig } = {}) {
    this.#config = options.config ?? config;
  }

  get directory(): string {
    return this.#config.stateDir;
  }

  async ensureDirectories(): Promise<void> {
    await mkdir(this.#config.stateDir, { recursive: true, mode: 0o700 });
    await mkdir(this.#config.reportsDir, { recursive: true, mode: 0o700 });
  }

  async save(record: AnalysisRecord): Promise<void> {
    if (!ANALYSIS_ID.test(record.analysis_id)) {
      throw new ReaderError("READER_STATE_ERROR", "Invalid reader analysis id.");
    }
    this.#memory.set(record.analysis_id, record);
    await this.ensureDirectories();
    const path = join(this.#config.stateDir, `${record.analysis_id}.json`);
    const temporary = `${path}.tmp-${process.pid}`;
    try {
      await writeFile(temporary, JSON.stringify(record), { mode: 0o600 });
      await rename(temporary, path);
    } catch (error) {
      throw new ReaderError(
        "READER_STATE_ERROR",
        `Could not persist reader analysis ${record.analysis_id}: ${errorMessage(error)}`,
        {
          details: { path },
          remediation: "Check that REAFORGE_STATE_DIR is writable.",
          cause: error,
        },
      );
    }
  }

  async get(analysisId: string): Promise<AnalysisRecord> {
    if (!ANALYSIS_ID.test(analysisId)) {
      throw new ReaderError(
        "READER_ANALYSIS_NOT_FOUND",
        `Reader analysis id ${JSON.stringify(analysisId)} is not valid.`,
        { details: { analysis_id: analysisId } },
      );
    }
    const cached = this.#memory.get(analysisId);
    if (cached !== undefined) return cached;
    const path = join(this.#config.stateDir, `${analysisId}.json`);
    try {
      const raw = await readFile(path, "utf8");
      const parsed = JSON.parse(raw) as AnalysisRecord;
      if (parsed.analysis_id !== analysisId) {
        throw new Error("analysis id mismatch");
      }
      this.#memory.set(analysisId, parsed);
      return parsed;
    } catch (error) {
      throw new ReaderError(
        "READER_ANALYSIS_NOT_FOUND",
        `Reader analysis ${analysisId} was not found in this process or the state directory.`,
        {
          details: { analysis_id: analysisId, path },
          remediation:
            "Run reaforge_analyze first, or set REAFORGE_STATE_DIR to the directory that holds the analysis.",
          cause: error,
        },
      );
    }
  }

  async has(analysisId: string): Promise<boolean> {
    try {
      await this.get(analysisId);
      return true;
    } catch {
      return false;
    }
  }

  async list(limit = 50): Promise<readonly AnalysisRecord[]> {
    await this.ensureDirectories();
    let names: readonly string[];
    try {
      names = (await readdir(this.#config.stateDir)).filter((name) =>
        /^reaforge_[0-9a-f]{32}\.json$/u.test(name),
      );
    } catch (error) {
      throw new ReaderError(
        "READER_STATE_ERROR",
        `Could not list reader analyses: ${errorMessage(error)}`,
        {
          details: { directory: this.#config.stateDir },
          remediation: "Check that REAFORGE_STATE_DIR is readable.",
          cause: error,
        },
      );
    }
    const records: AnalysisRecord[] = [];
    for (const name of names) {
      const analysisId = name.slice(0, -".json".length);
      try {
        records.push(await this.get(analysisId));
      } catch {
        // A corrupt or concurrently replaced record is omitted rather than
        // blocking the rest of the listing.
      }
    }
    records.sort((left, right) => right.updated_at.localeCompare(left.updated_at));
    return records.slice(0, Math.max(1, Math.min(limit, 200)));
  }
}
