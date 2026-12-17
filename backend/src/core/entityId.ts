// Copied from core/entityId.ts by scripts/sync-core.mjs. Edit it there and run the script.
/**
 * What an entity ID looks like, once for the whole app: `domain.object_id`, lowercase letters, digits
 * and `_`. The domain starts with a letter, so a number like "20.5" is never taken for an ID (every
 * HA domain starts with a letter).
 */
const ENTITY_ID_SOURCE = String.raw`[a-z][a-z0-9_]*\.[a-z0-9_]+`;

/** A whole text is one entity ID. */
export const ENTITY_ID = new RegExp(`^${ENTITY_ID_SOURCE}$`);

/** An entity ID with word edges inside a longer text (capture group 1 is the ID). */
export const ENTITY_ID_IN_TEXT = new RegExp(`\\b(${ENTITY_ID_SOURCE})\\b`, "g");

/** An entity ID in single or double quotes inside a template (capture group 1 or 2 is the ID). */
export const ENTITY_ID_IN_QUOTES = new RegExp(
  `'(${ENTITY_ID_SOURCE})'|"(${ENTITY_ID_SOURCE})"`,
  "g",
);

/** An entity ID after `states.` in a template (capture group 1 is the ID). */
export const ENTITY_ID_AFTER_STATES = new RegExp(`states\\.(${ENTITY_ID_SOURCE})`, "g");

/** An entity ID in quotes or after `states.` (capture group 1, 2 or 3 is the ID). */
export const ENTITY_ID_IN_FORMULA = new RegExp(
  `${ENTITY_ID_IN_QUOTES.source}|${ENTITY_ID_AFTER_STATES.source}`,
  "g",
);

/** The ID source for patterns that put more around it (for example `{{ states('…') }}`). */
export const ENTITY_ID_PATTERN_SOURCE = ENTITY_ID_SOURCE;

/**
 * A service (action) name, `domain.service`, as in `action: notify.mobile_app_phone`. Its own rule,
 * not the entity ID: a service is called by name and is not renamed with an entity.
 */
export const SERVICE_NAME = /^[a-z0-9_]+\.[a-z0-9_]+$/;

/**
 * Entities every home has, so a blueprint made from an automation leaves them fixed: the sun and the
 * home zone.
 */
export const SHARED_ENTITIES: ReadonlySet<string> = new Set(["sun.sun", "zone.home"]);

type ThingKeyKind = "entity" | "device" | "area";

/**
 * Keys whose value names one thing of the home. `zone` (zone trigger and condition) and `scene`
 * (the short step `- scene: scene.x`) name an entity too (counter-review G6: they stayed fixed
 * without a word). A map: a key like `constructor` in a flow is none.
 */
export const THING_KEYS: ReadonlyMap<string, ThingKeyKind> = new Map<string, ThingKeyKind>([
  ["entity_id", "entity"],
  ["device_id", "device"],
  ["area_id", "area"],
  ["zone", "entity"],
  ["scene", "entity"],
]);
