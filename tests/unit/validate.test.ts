import { mkdtemp, mkdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { validateApkPath } from "../../src/analysis/validate.js";

const directories: string[] = [];

async function temporaryDirectory(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "reaforge-validate-"));
  directories.push(directory);
  return directory;
}

afterEach(async () => {
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

describe("validateApkPath", () => {
  it("admits a real ZIP-signature APK and returns its digest identity", async () => {
    const directory = await temporaryDirectory();
    const path = join(directory, "sample.apk");
    await writeFile(path, Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00]));
    const identity = await validateApkPath(path);
    expect(identity.filename).toBe("sample.apk");
    expect(identity.bytes).toBe(6);
    expect(identity.sha256).toMatch(/^[0-9a-f]{64}$/u);
    expect(identity.resolved_path).toBe(path);
  });

  it("accepts an empty ZIP end-of-central-directory signature", async () => {
    const directory = await temporaryDirectory();
    const path = join(directory, "empty-archive.apk");
    await writeFile(path, Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    await expect(validateApkPath(path)).resolves.toMatchObject({ bytes: 4 });
  });

  it("resolves symlinks to the canonical target", async () => {
    const directory = await temporaryDirectory();
    const target = join(directory, "real.apk");
    const link = join(directory, "link.apk");
    await writeFile(target, Buffer.from([0x50, 0x4b, 0x03, 0x04]));
    await symlink(target, link);
    const identity = await validateApkPath(link);
    expect(identity.caller_path).toBe(link);
    expect(identity.filename).toBe("link.apk");
    expect(identity.resolved_path).toBe(target);
  });

  it("rejects relative paths, non-APK extensions, NUL bytes and empty files", async () => {
    const directory = await temporaryDirectory();
    await expect(validateApkPath("./relative.apk")).rejects.toMatchObject({
      code: "APK_INPUT_REJECTED",
    });
    await expect(validateApkPath(join(directory, "file.zip"))).rejects.toThrowError(
      /Only a caller-selected .apk/u,
    );
    await expect(validateApkPath(join(directory, "nul\u0000.apk"))).rejects.toThrowError(
      /NUL/u,
    );

    const empty = join(directory, "empty.apk");
    await writeFile(empty, Buffer.alloc(0));
    await expect(validateApkPath(empty)).rejects.toThrowError(/empty/u);
  });

  it("rejects non-ZIP content and directories", async () => {
    const directory = await temporaryDirectory();
    const text = join(directory, "text.apk");
    await writeFile(text, "this is not a zip");
    await expect(validateApkPath(text)).rejects.toThrowError(/ZIP/u);

    const nested = join(directory, "directory.apk");
    await mkdir(nested);
    await expect(validateApkPath(nested)).rejects.toThrowError(/regular file/u);
  });

  it("rejects missing paths without leaking a stack trace", async () => {
    const directory = await temporaryDirectory();
    await expect(validateApkPath(join(directory, "missing.apk"))).rejects.toMatchObject({
      code: "APK_INPUT_REJECTED",
      remediation: {
        action: "Pass an absolute path to an APK you own or are authorized to analyze.",
      },
    });
  });
});
