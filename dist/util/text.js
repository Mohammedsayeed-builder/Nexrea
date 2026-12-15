export const clampText = (value, maxChars) => {
    if (value.length <= maxChars)
        return value;
    if (maxChars <= 0)
        return "";
    const marker = `… [truncated ${value.length - maxChars} chars]`;
    if (maxChars <= marker.length + 8)
        return value.slice(0, maxChars);
    return `${value.slice(0, maxChars - marker.length - 1).trimEnd()} ${marker}`;
};
export const oneLine = (value, maxChars = 300) => clampText(value.replace(/\s+/gu, " ").trim(), maxChars);
export function pageOf(items, offset, limit) {
    const total = items.length;
    const start = Math.max(0, Math.min(offset, total));
    const page = items.slice(start, start + limit);
    const next = start + page.length < total ? start + page.length : null;
    return { items: page, total, offset: start, limit, next_offset: next };
}
export const isRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
export function asString(value) {
    return typeof value === "string" ? value : null;
}
export function asNumber(value) {
    return typeof value === "number" && Number.isFinite(value) ? value : null;
}
export function asBoolean(value) {
    return typeof value === "boolean" ? value : null;
}
export function asArray(value) {
    return Array.isArray(value) ? value : [];
}
export function uniqueStrings(values) {
    return [...new Set(values.filter((value) => Boolean(value)))];
}
export const nowIso = () => new Date().toISOString();
//# sourceMappingURL=text.js.map