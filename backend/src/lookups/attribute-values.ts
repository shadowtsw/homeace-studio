import { isRecord } from "../common/utils/record";
import { WEEKDAYS } from "../core/schedules/scheduleFormat";
import { VALUE_MAX_LENGTH } from "./value-lists";

/** What a formula can read of an entity as one value. Lists and objects are none. */
export type AttributeValue = string | number | boolean;

/** One attribute; `value: null` when it has none right now (a light that is off has no brightness). */
export type EntityAttribute = { name: string; value: AttributeValue | null };

/** What GET /api/entities/:entityId/attributes answers. */
export type EntityAttributes = { entityId: string; attributes: EntityAttribute[] };

/** At most this many: far more than any entity has, but a broken integration cannot send endless ones. */
export const ATTRIBUTES_MAX = 200;
/** Longest name passed on; HA's attribute names are short words. */
export const ATTRIBUTE_NAME_MAX_LENGTH = 100;
const CUT_OFF = "…";

/** Hold a key to a camera or a picture; nobody needs them here, so they never leave the backend. */
const SECRET_NAMES: ReadonlySet<string> = new Set(["access_token", "entity_picture", "token"]);
/** Lists while the light is on, nothing while it is off: as an empty value they would look usable. */
const LIST_NAMES: ReadonlySet<string> = new Set([
  "hs_color",
  "rgb_color",
  "rgbw_color",
  "rgbww_color",
  "xy_color",
]);

const isPassedOn = (name: string): boolean =>
  name !== "" && name.length <= ATTRIBUTE_NAME_MAX_LENGTH && !SECRET_NAMES.has(name);

/**
 * The attributes a formula can read as a text, a number or yes/no, in HA's order, as fresh objects.
 * A long text is cut: it is only shown. `alsoNamed` are names the entity has at other times (the
 * extras of a schedule's other blocks); without a value now they come with `null`.
 *
 * @example attributeValuesOf({ attributes: { brightness: null, effect_list: ["a"] } })
 *   // [{ name: "brightness", value: null }]
 */
export function attributeValuesOf({
  attributes,
  alsoNamed = [],
}: {
  attributes: unknown;
  alsoNamed?: string[];
}): EntityAttribute[] {
  const now = isRecord(attributes) ? Object.entries(attributes) : [];
  const values = new Map<string, AttributeValue | null>();

  for (const [name, value] of now) {
    if (!isPassedOn(name) || (value === null && LIST_NAMES.has(name))) continue;
    const shown = shownValue(value);
    if (shown !== undefined) values.set(name, shown);
  }
  const taken = new Set(now.map(([name]) => name));
  for (const name of alsoNamed) if (isPassedOn(name) && !taken.has(name)) values.set(name, null);

  return [...values].slice(0, ATTRIBUTES_MAX).map(([name, value]) => ({ name, value }));
}

function shownValue(value: unknown): AttributeValue | null | undefined {
  if (value === null || typeof value === "boolean" || typeof value === "number") return value;
  if (typeof value !== "string") return undefined;

  return value.length > VALUE_MAX_LENGTH ? value.slice(0, VALUE_MAX_LENGTH) + CUT_OFF : value;
}

/**
 * The names of the extras of all blocks of a schedule, each once, from the answer of HA's action
 * `schedule.get_schedule`. Extras that are a list or an object in every block are left out.
 */
export function scheduleExtraNames({
  answer,
  entityId,
}: {
  answer: unknown;
  entityId: string;
}): string[] {
  const response = isRecord(answer) ? answer.response : null;
  const week = isRecord(response) ? response[entityId] : null;
  if (!isRecord(week)) return [];

  const blocks = WEEKDAYS.flatMap((day): unknown[] => {
    const list = week[day];
    return Array.isArray(list) ? list : [];
  });
  const names = blocks.flatMap((block) => {
    const data = isRecord(block) && isRecord(block.data) ? block.data : {};
    return Object.keys(data).filter((name) => shownValue(data[name]) !== undefined);
  });

  return [...new Set(names)];
}
