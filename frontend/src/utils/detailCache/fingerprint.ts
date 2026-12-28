import { withSortedKeys } from "@/utils/drafts";

/** Two independent starts, so that two different answers never look the same by chance. */
const SEEDS = [0x9e3779b9, 0x5bd1e995] as const;

export type Fingerprint = {
  print: string;
  /** Characters of the answer as JSON. */
  size: number;
};

/**
 * What tells two answers of HA apart without keeping both as text: the same data gives the same
 * print whatever the order of its keys. Not `crypto.subtle`: browsers have it only over HTTPS, and
 * most HA homes run without.
 */
export function fingerprintOf(value: unknown): Fingerprint {
  const text = JSON.stringify(withSortedKeys(value)) ?? "";
  const sums = SEEDS.map((seed) => checksum(text, seed).toString(36));
  return { print: [text.length, ...sums].join("."), size: text.length };
}

/** cyrb53: a checksum of 53 bits, quick and well spread; nothing secret depends on it. */
function checksum(text: string, seed: number): number {
  let high = 0xdeadbeef ^ seed;
  let low = 0x41c6ce57 ^ seed;
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    high = Math.imul(high ^ code, 2654435761);
    low = Math.imul(low ^ code, 1597334677);
  }
  high = Math.imul(high ^ (high >>> 16), 2246822507) ^ Math.imul(low ^ (low >>> 13), 3266489909);
  low = Math.imul(low ^ (low >>> 16), 2246822507) ^ Math.imul(high ^ (high >>> 13), 3266489909);
  return 4294967296 * (2097151 & low) + (high >>> 0);
}
