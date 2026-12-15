import { describe, expect, it } from "vitest";
import {
  fileSize,
  newId,
  sha256Json,
  sha256Text,
  stableId,
  stableStringify,
} from "../../src/util/hash.js";
import {
  asArray,
  asBoolean,
  asNumber,
  asString,
  clampText,
  isRecord,
  oneLine,
  pageOf,
  uniqueStrings,
} from "../../src/util/text.js";
import { writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

describe("hash utilities", () => {
  it("computes stable SHA-256 and canonical JSON", () => {
    expect(sha256Text("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
    expect(stableStringify({ b: 1, a: { d: 2, c: [3, 1] } })).toBe(
      '{"a":{"c":[3,1],"d":2},"b":1}',
    );
    expect(sha256Json({ a: 1, b: 2 })).toBe(sha256Json({ b: 2, a: 1 }));
  });

  it("generates prefixed ids and stable ids", () => {
    expect(newId("reaforge")).toMatch(/^reaforge_[0-9a-f]{32}$/u);
    expect(newId("reaforge")).not.toBe(newId("reaforge"));
    expect(stableId("apf", { a: 1, b: 2 })).toBe(stableId("apf", { b: 2, a: 1 }));
    expect(stableId("apf", { a: 1 })).not.toBe(stableId("apf", { a: 2 }));
  });

  it("sizes files and fails for missing paths", async () => {
    const path = join(tmpdir(), `hash-test-${process.pid}.bin`);
    await writeFile(path, Buffer.alloc(17));
    try {
      expect(await fileSize(path)).toBe(17);
    } finally {
      await rm(path, { force: true });
    }
    await expect(fileSize(path)).rejects.toThrowError();
  });
});

describe("text utilities", () => {
  it("coerces untrusted values without throwing", () => {
    expect(asString("x")).toBe("x");
    expect(asString(1)).toBeNull();
    expect(asNumber(1)).toBe(1);
    expect(asNumber("1")).toBeNull();
    expect(asNumber(Number.NaN)).toBeNull();
    expect(asBoolean(true)).toBe(true);
    expect(asBoolean("true")).toBeNull();
    expect(asArray([1])).toEqual([1]);
    expect(asArray("x")).toEqual([]);
    expect(isRecord({})).toBe(true);
    expect(isRecord([])).toBe(false);
    expect(isRecord(null)).toBe(false);
  });

  it("deduplicates strings while dropping nullish values", () => {
    expect(uniqueStrings(["a", null, "a", undefined, "b"])).toEqual(["a", "b"]);
  });

  it("pages deterministically and reports the next offset", () => {
    expect(pageOf([1, 2, 3, 4, 5], 0, 2)).toEqual({
      items: [1, 2],
      total: 5,
      offset: 0,
      limit: 2,
      next_offset: 2,
    });
    expect(pageOf([1, 2, 3], 2, 2)).toMatchObject({
      items: [3],
      next_offset: null,
    });
    expect(pageOf([1, 2, 3], 99, 2)).toMatchObject({ items: [], next_offset: null });
    expect(pageOf([1, 2, 3], -1, 0)).toMatchObject({ offset: 0, limit: 0, items: [] });
  });

  it("clamps and flattens text explicitly", () => {
    expect(clampText("abcdef", 3)).toBe("abc");
    expect(clampText("abcdef", 100)).toBe("abcdef");
    expect(clampText("x".repeat(100), 50)).toContain("truncated");
    expect(clampText("x".repeat(100), 50).length).toBeLessThanOrEqual(50);
    expect(oneLine("a\nb\tc", 100)).toBe("a b c");
    expect(oneLine("abcdef", 4)).toBe("abcd");
  });
});
