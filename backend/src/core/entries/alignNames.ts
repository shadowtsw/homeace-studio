// Copied from core/entries/alignNames.ts by scripts/sync-core.mjs. Edit it there and run the script.
/**
 * Entries "Alle angleichen" sends in one request at most (0.17.3, question 4b): the backend refuses
 * more, the page sends more in parts of this size. HA writes the whole automations.yaml (scripts.yaml,
 * scenes.yaml) and reloads the entry for each one, one after the other, about a second each on a slow
 * HA: 25 keep a request well under a minute, so the page shows progress between requests and an
 * aborted request leaves at most 25 open questions.
 */
export const ALIGN_NAMES_MAX = 25;
