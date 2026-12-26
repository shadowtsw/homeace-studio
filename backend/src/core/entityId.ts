// Copied from core/entityId.ts by scripts/sync-core.mjs. Edit it there and run the script.
/**
 * What an entity ID looks like, once for the whole app: `domain.object_id`, lowercase letters, digits
 * and `_`. The domain starts with a letter, so a number like "20.5" is never taken for an ID (every
 * HA domain starts with a letter).
 */
const ENTITY_ID_SOURCE = String.raw`[a-z][a-z0-9_]*\.[a-z0-9_]+`;

/** A whole text is one entity ID. */
export const ENTITY_ID = new RegExp(`^${ENTITY_ID_SOURCE}$`);

/** HA's longest entity ID (`MAX_LENGTH_STATE_ENTITY_ID` in HA's core). */
export const ENTITY_ID_MAX_LENGTH = 255;

/**
 * Wider than ENTITY_ID on purpose: HA's own rule lets a domain start with a digit. Every ID HA can
 * have fits; HA's rule is as strict or stricter in every other point (no `__`, no `_` at an edge).
 */
const POSSIBLE_ENTITY_ID = /^[a-z0-9_]+\.[a-z0-9_]+$/;

/**
 * True for a text that can be an entity ID in HA, for checking one that comes from outside (an
 * address, a request): refusing a real ID would lock the user out of it, so this never is stricter
 * than HA. Not for finding IDs in a text: a number like "20.5" passes.
 *
 * @example isPossibleEntityId("light.kitchen") // true
 * @example isPossibleEntityId("3d_printer.nozzle") // true
 * @example isPossibleEntityId("light_kitchen") // false
 */
export function isPossibleEntityId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= ENTITY_ID_MAX_LENGTH &&
    POSSIBLE_ENTITY_ID.test(value)
  );
}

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
