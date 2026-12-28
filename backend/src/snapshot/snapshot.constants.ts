/** Reading every flow takes a moment; several requests in a row share one snapshot. */
export const SNAPSHOT_CACHE_MS = 20_000;

/**
 * What an open page reads once a minute is what HA tells nobody (a lamp out of reach): a reading
 * older than this would add to that minute. Pages whose minute strikes close together share one.
 */
export const MINUTE_READING_MAX_AGE_MS = 5_000;

/** Injection token for the clock, so tests control time. */
export const SNAPSHOT_CLOCK = Symbol("SNAPSHOT_CLOCK");
