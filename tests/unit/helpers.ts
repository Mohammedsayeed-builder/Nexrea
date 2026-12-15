import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { ReaCallOutcome } from "../../src/rea/client.js";

const fixtureDirectory = new URL("../fixtures/rea/", import.meta.url);

export function fixturePath(name: string): string {
  return fileURLToPath(new URL(name, fixtureDirectory));
}

export function loadEvidence(name: string): Record<string, unknown> {
  return JSON.parse(readFileSync(fixturePath(name), "utf8")) as Record<string, unknown>;
}

export function outcomeFor(
  evidence: Record<string, unknown>,
  tool = typeof evidence.operation === "string" ? evidence.operation : "inspect_analysis_view",
): ReaCallOutcome {
  return {
    tool,
    ok: true,
    is_error: false,
    duration_ms: 1,
    evidence,
    text: JSON.stringify(evidence),
    error: null,
  };
}
