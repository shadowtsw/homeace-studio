// Copied from core/blueprints/entityValues.ts by scripts/sync-core.mjs. Edit it there and run the script.
/**
 * Values HA reads as an entity ID in place of a value (R36-7, 0.17.0): a time at a helper's time
 * (`at: input_datetime.wake_up`, also `after` / `before` of a time condition), a limit at a helper's
 * number (`above: input_number.lux_limit`, `below`), and the state of a state condition compared
 * with an input helper's state (`state: input_select.mode`). Such a value names a thing of the home
 * just like `entity_id` does: who gets the blueprint has no such helper.
 */

/** Keys whose value may be an entity ID instead of a time or a number. */
const ENTITY_VALUE_KEYS: ReadonlySet<string> = new Set(["at", "after", "before", "above", "below"]);
/** A state condition compares with an input helper's state only (HA's `INPUT_ENTITY_ID`). */
const STATE_KEY = "state";
const INPUT_HELPER_ID = /^input_(?:select|text|number|boolean|datetime)\.[a-z0-9_]+$/;
/** An entity ID whose domain starts with a letter: "20.5" or "1.5" stay numbers. */
const ENTITY_ID = /^[a-z_][a-z0-9_]*\.[a-z0-9_]+$/;

/** What an entity ID at this key must look like; null where a value never names an entity. */
function patternAt(key: string): RegExp | null {
  if (key === STATE_KEY) return INPUT_HELPER_ID;
  return ENTITY_VALUE_KEYS.has(key) ? ENTITY_ID : null;
}

/**
 * The entity IDs a value names at this key (a list only when every item is one), or none.
 *
 * @example entityIdsAsValue({ key: "at", value: "input_datetime.wake_up" }) // ["input_datetime.wake_up"]
 * @example entityIdsAsValue({ key: "at", value: ["07:00:00", "input_datetime.wake_up"] }) // []
 * @example entityIdsAsValue({ key: "state", value: "light.kitchen" }) // [] (only input helpers)
 */
export function entityIdsAsValue({ key, value }: { key: string; value: unknown }): string[] {
  const test = patternAt(key);
  if (!test) return [];
  const items = Array.isArray(value) ? value : [value];
  const isAll =
    items.length > 0 && items.every((item) => typeof item === "string" && test.test(item));
  return isAll ? (items as string[]) : [];
}

/** Whether a key may hold an entity in place of a value: an item of such a list is checked there. */
export function isEntityValueKey(key: string): boolean {
  return key === STATE_KEY || ENTITY_VALUE_KEYS.has(key);
}
