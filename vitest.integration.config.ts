import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/integration/**/*.test.ts"],
    environment: "node",
    testTimeout: 1_800_000,
    hookTimeout: 300_000,
    // Real REA/JADX subprocesses are expensive. Keep integration files
    // sequential unless a file explicitly opts into concurrency.
    fileParallelism: false,
  },
});
