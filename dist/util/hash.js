import { createHash, randomBytes } from "node:crypto";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
export const sha256Text = (value) => createHash("sha256").update(value).digest("hex");
export const sha256Json = (value) => sha256Text(stableStringify(value));
export async function sha256File(path) {
    const hash = createHash("sha256");
    await new Promise((resolve, reject) => {
        const stream = createReadStream(path);
        stream.on("data", (chunk) => hash.update(chunk));
        stream.on("error", reject);
        stream.on("end", () => resolve());
    });
    return hash.digest("hex");
}
export function stableStringify(value) {
    return JSON.stringify(sortValue(value));
}
function sortValue(value) {
    if (Array.isArray(value))
        return value.map(sortValue);
    if (value !== null && typeof value === "object") {
        return Object.fromEntries(Object.entries(value)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([key, item]) => [key, sortValue(item)]));
    }
    return value;
}
export function newId(prefix) {
    return `${prefix}_${randomBytes(16).toString("hex")}`;
}
export function stableId(prefix, value) {
    return `${prefix}_${sha256Json(value).slice(0, 32)}`;
}
export async function fileSize(path) {
    return (await stat(path)).size;
}
//# sourceMappingURL=hash.js.map