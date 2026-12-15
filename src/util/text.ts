export const clampText = (value: string, maxChars: number): string => {
  if (value.length <= maxChars) return value;
  if (maxChars <= 0) return "";
  const marker = `… [truncated ${value.length - maxChars} chars]`;
  if (maxChars <= marker.length + 8) return value.slice(0, maxChars);
  return `${value.slice(0, maxChars - marker.length - 1).trimEnd()} ${marker}`;
};

export const oneLine = (value: string, maxChars = 300): string =>
  clampText(value.replace(/\s+/gu, " ").trim(), maxChars);

export function pageOf<T>(
  items: readonly T[],
  offset: number,
  limit: number,
): { items: T[]; total: number; offset: number; limit: number; next_offset: number | null } {
  const total = items.length;
  const start = Math.max(0, Math.min(offset, total));
  const page = items.slice(start, start + limit);
  const next = start + page.length < total ? start + page.length : null;
  return { items: page, total, offset: start, limit, next_offset: next };
}

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

export function asString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

export function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function asBoolean(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}

export function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

export function uniqueStrings(values: readonly (string | null | undefined)[]): string[] {
  return [...new Set(values.filter((value): value is string => Boolean(value)))];
}

export const nowIso = (): string => new Date().toISOString();
