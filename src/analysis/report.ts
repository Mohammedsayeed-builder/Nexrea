import { mkdir, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { ReaderError, errorMessage } from "../errors.js";

export interface WriteReportOptions {
  readonly reportsDir: string;
  readonly analysisId: string;
  readonly extension: "json" | "md";
  readonly content: string;
}

export async function writeReportFile(options: WriteReportOptions): Promise<string> {
  if (!/^reaforge_[0-9a-f]{32}$/u.test(options.analysisId)) {
    throw new ReaderError("REPORT_EXPORT_FAILED", "Invalid analysis id for report export.");
  }
  await mkdir(options.reportsDir, { recursive: true, mode: 0o700 });
  const path = join(options.reportsDir, `${options.analysisId}.${options.extension}`);
  const temporary = `${path}.tmp-${process.pid}-${Date.now()}`;
  try {
    await writeFile(temporary, options.content, { mode: 0o600 });
    await rename(temporary, path);
    return path;
  } catch (error) {
    throw new ReaderError(
      "REPORT_EXPORT_FAILED",
      `Could not write report ${path}: ${errorMessage(error)}`,
      {
        details: { path, analysis_id: options.analysisId },
        remediation: "Check that REAFORGE_REPORTS_DIR is writable.",
        cause: error,
      },
    );
  }
}
