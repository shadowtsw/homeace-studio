export const EDITOR_REPOSITORY = Symbol("EDITOR_REPOSITORY");

/** Languages the UI has; the catalog texts come from HA in the same language. */
export const CATALOG_LANGUAGES = ["de", "en", "fr", "es", "ru"] as const;
export const DEFAULT_CATALOG_LANGUAGE = "de";

/** The catalog changes only when integrations change; reload it at most every 10 minutes. */
export const CATALOG_CACHE_MS = 10 * 60 * 1000;

/**
 * Words of device blocks kept at most (language × integration); far more than a home has, so
 * requests naming made-up integrations cannot fill the memory.
 */
export const MAX_CACHED_DEVICE_WORDS = 2000;

/** Automations and scripts, the kinds that have a flow (same values as FLOW_KIND). */
export const FLOW_KINDS = ["automation", "script"] as const;

export const FLOW_NAME_MAX_LENGTH = 100;

/** Injection token for the clock that makes new automation ids; tests pass a fixed one. */
export const FLOW_CLOCK = Symbol("FLOW_CLOCK");

/**
 * HA registers the entity of a new flow after reloading all automations or scripts, which takes
 * longer than for a helper. These are the pauses after each look-up, 5 s in all: a few short ones,
 * so nothing stands still once HA has it (usually within half a second), then long ones, because
 * every look-up loads the whole entity registry while HA is busy reloading.
 */
export const FLOW_LOOKUP_DELAYS_MS: readonly number[] = [
  ...Array<number>(8).fill(50),
  ...Array<number>(23).fill(200),
];
