import { open, realpath, stat } from "node:fs/promises";
import { basename, extname, isAbsolute, resolve } from "node:path";
import { ReaderError } from "../errors.js";
import { sha256File } from "../util/hash.js";
const MAX_APK_BYTES = 4 * 1024 * 1024 * 1024;
function readMagic(path) {
    return new Promise((resolvePromise, reject) => {
        void (async () => {
            const handle = await open(path, "r");
            try {
                const buffer = Buffer.alloc(4);
                const { bytesRead } = await handle.read(buffer, 0, 4, 0);
                resolvePromise(buffer.subarray(0, bytesRead));
            }
            finally {
                await handle.close();
            }
        })().catch(reject);
    });
}
export async function validateApkPath(callerPath) {
    if (callerPath.includes("\u0000")) {
        throw new ReaderError("APK_INPUT_REJECTED", "APK path contains a NUL character.");
    }
    if (!isAbsolute(callerPath)) {
        throw new ReaderError("APK_INPUT_REJECTED", "APK path must be absolute so the caller-selected target is unambiguous.", { details: { path: callerPath } });
    }
    if (extname(callerPath).toLowerCase() !== ".apk") {
        throw new ReaderError("APK_INPUT_REJECTED", "Only a caller-selected .apk file is accepted.", { details: { path: callerPath } });
    }
    let resolvedPath;
    let size;
    try {
        resolvedPath = await realpath(resolve(callerPath));
        const info = await stat(resolvedPath);
        if (!info.isFile()) {
            throw new ReaderError("APK_INPUT_REJECTED", "APK path is not a regular file.", {
                details: { path: callerPath },
            });
        }
        size = info.size;
    }
    catch (error) {
        if (error instanceof ReaderError)
            throw error;
        throw new ReaderError("APK_INPUT_REJECTED", "APK path cannot be read as a regular file.", {
            details: { path: callerPath },
            remediation: "Pass an absolute path to an APK you own or are authorized to analyze.",
            cause: error,
        });
    }
    if (size <= 0) {
        throw new ReaderError("APK_INPUT_REJECTED", "APK file is empty.");
    }
    if (size > MAX_APK_BYTES) {
        throw new ReaderError("APK_INPUT_REJECTED", "APK file exceeds the 4 GiB reader admission limit.", {
            details: { bytes: size },
        });
    }
    const magic = await readMagic(resolvedPath);
    const isZip = (magic[0] === 0x50 &&
        magic[1] === 0x4b &&
        magic[2] === 0x03 &&
        magic[3] === 0x04) ||
        (magic[0] === 0x50 &&
            magic[1] === 0x4b &&
            magic[2] === 0x05 &&
            magic[3] === 0x06);
    if (!isZip) {
        throw new ReaderError("APK_INPUT_REJECTED", "File does not begin with a ZIP local-file or end-of-central-directory signature.", {
            details: {
                path: callerPath,
                magic_hex: magic.toString("hex"),
            },
            remediation: "Select a valid APK; the reader does not parse arbitrary archives.",
        });
    }
    const sha256 = await sha256File(resolvedPath);
    return {
        caller_path: callerPath,
        resolved_path: resolvedPath,
        filename: basename(callerPath),
        bytes: size,
        sha256,
    };
}
//# sourceMappingURL=validate.js.map