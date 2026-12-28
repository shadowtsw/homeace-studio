/**
 * What the details remember of entries that were open (docs/features/detail-cache.md). Only in the
 * memory of the page, never in the browser's storage.
 */

/** At most this many entries are remembered; 0 switches it off, and the details load as without it. */
export const DETAIL_CACHE_MAX_ENTRIES = 12;

/** So long nobody looked at it or edited it: its state is not shown any more, not even for a moment. */
export const DETAIL_CACHE_MAX_AGE_MS = 60 * 60_000;

/** An answer over so many characters of JSON is not remembered. */
export const DETAIL_CACHE_MAX_ANSWER = 1_000_000;

/** All remembered answers together. */
export const DETAIL_CACHE_MAX_TOTAL = 16_000_000;

/** How often what got too old is thrown away while the page is on screen. */
export const DETAIL_CACHE_SWEEP_MS = 5 * 60_000;

/** The answers of HA an open entry or entity consists of, each remembered on its own. */
export const DETAIL_KIND = {
  flow: "flow",
  dependencies: "dependencies",
  runs: "runs",
  versions: "versions",
  /** The properties of a plain entity. */
  properties: "properties",
} as const;
export type DetailKind = (typeof DETAIL_KIND)[keyof typeof DETAIL_KIND];
