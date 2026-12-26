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
 * longer than for a helper; look for it up to 100 × 50 ms. The short pause keeps a duplicate from
 * standing still after HA has registered the entity.
 */
export const FLOW_LOOKUP_ATTEMPTS = 100;
export const FLOW_LOOKUP_DELAY_MS = 50;
