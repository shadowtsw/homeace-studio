import { createHash } from "node:crypto";

/**
 * The same config whatever the order of its keys; a key set to `undefined` counts as missing. Used
 * by the save guard of flows, scenes and helper settings (HA's state vs. the editor's base).
 */
export function sameConfig(first: unknown, second: unknown): boolean {
  return fingerprintOf(first) === fingerprintOf(second);
}

/** A short fingerprint of a config; the order of keys does not count. */
export function fingerprintOf(config: unknown): string {
  return createHash("sha256").update(stableJson(config)).digest("hex");
}

/** Plain code-unit order, not the locale's: the same on every machine. */
function compareKeys(first: string, second: string): number {
  if (first < second) return -1;
  return first > second ? 1 : 0;
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([first], [second]) => compareKeys(first, second));
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}
