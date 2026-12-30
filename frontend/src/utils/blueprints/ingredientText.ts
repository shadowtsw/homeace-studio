import { FIELD_KIND } from "@/core/blueprints/import/blueprintFormat";
import { readSimpleConditional } from "@/core/blueprints/form/conditional";
import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import { isEmptyFor, isMultiple, readThingFilter } from "@/core/blueprints/import/selectors";
import { isRecord } from "@/core/blueprints/import/tree";
import { listOfSteps } from "@/core/blueprints/recipe/placeSteps";
import { writeYaml } from "@/core/blueprints/recipe/yamlWriter";
import { formatValue } from "@/utils/flow/formatValue";
import { helperIdOf } from "@/utils/blueprints/helperValues";
import type { FlowTexts } from "@/utils/flow/toDisplayFlow";

/** Selector kinds with a word of their own; the others are named by their field kind. */
export const SELECTOR_WORDS = [
  "entity",
  "device",
  "area",
  "target",
  "floor",
  "label",
  "action",
  "condition",
  "trigger",
  "time",
  "date",
  "datetime",
  "duration",
  "number",
  "boolean",
  "text",
  "select",
  "color_rgb",
  "color_temp",
  "template",
  "object",
] as const;

const WORDS: ReadonlySet<string> = new Set(SELECTOR_WORDS);
/** Kinds with a word for several of them ("Geräte", `blueprints.things.*`). */
const LIST_WORDS: ReadonlySet<string> = new Set(["entity", "device", "area", "floor", "label"]);

/**
 * Things with a word of their own (`blueprints.thing.*`): domain → device classes that have one; the
 * domain itself is "any".
 */
const THING_WORDS: ReadonlyMap<string, readonly string[]> = new Map([
  [
    "binary_sensor",
    [
      "motion",
      "occupancy",
      "presence",
      "door",
      "window",
      "opening",
      "garage_door",
      "moisture",
      "smoke",
      "gas",
      "vibration",
    ],
  ],
  ["sensor", ["temperature", "humidity", "illuminance", "power", "energy", "battery"]],
  ["cover", ["shutter", "blind", "garage", "awning", "curtain"]],
  ["light", []],
  ["switch", []],
  ["climate", []],
  ["fan", []],
  ["lock", []],
  ["media_player", []],
  ["person", []],
  ["device_tracker", []],
  ["zone", []],
  ["scene", []],
  ["script", []],
  ["automation", []],
  ["input_boolean", []],
  ["input_number", []],
  ["input_select", []],
  ["input_datetime", []],
  ["button", []],
  ["vacuum", []],
  ["camera", []],
  ["alarm_control_panel", []],
  ["siren", []],
  ["valve", []],
  ["humidifier", []],
  ["calendar", []],
  ["timer", []],
  ["weather", []],
  ["remote", []],
]);

/** The one domain all filters of an entity field name; null when they name none or several. */
function oneDomainOf(entities: { domains: string[] }[]): string | null {
  if (entities.length === 0 || entities.some((filter) => filter.domains.length === 0)) return null;
  const domains = new Set(entities.flatMap((filter) => filter.domains));
  const [domain = null] = domains;
  return domains.size === 1 ? domain : null;
}

/**
 * The word for a list of things (R36-9): "Lampen" for a field of several entities of one domain,
 * "Entitäten" for several of any kind. `thingCount` has the same words with a number ("2 Lampen").
 */
export function thingListKey({
  domain,
  isCounted = false,
}: {
  domain: string | null;
  isCounted?: boolean;
}): string {
  const group = isCounted ? "thingCount" : "things";
  return `blueprints.${group}.${domain && THING_WORDS.has(domain) ? domain : "entity"}`;
}

/** The locale key of one kind of thing ("ein Bewegungsmelder"); null for a domain without a word. */
export function thingKeyOf({
  domain,
  deviceClass,
}: {
  domain: string;
  deviceClass: string;
}): string | null {
  const classes = THING_WORDS.get(domain);
  if (!classes) return null;
  return `blueprints.thing.${domain}.${classes.includes(deviceClass) ? deviceClass : "any"}`;
}

/**
 * "ein Bewegungsmelder" instead of "eine Entität": an entity field whose filters all name the same
 * domain (and device class); "Lampen" for a field of several (by domain only). Null when the field
 * allows more than one kind of thing, so that only "Entität" or "Gerät" would be left to say.
 */
export function thingWordKey(ingredient: Ingredient): string | null {
  const { selector } = ingredient;
  if (selector.kind !== "entity") return null;
  const { entities } = readThingFilter(selector);
  const domain = oneDomainOf(entities);
  if (!domain) return null;
  if (isMultiple(selector)) return THING_WORDS.has(domain) ? thingListKey({ domain }) : null;
  const deviceClasses = new Set(entities.flatMap((filter) => filter.deviceClasses));
  const isOneClass =
    deviceClasses.size === 1 && entities.every((filter) => filter.deviceClasses.length > 0);
  const [deviceClass = ""] = deviceClasses;
  return thingKeyOf({ domain, deviceClass: isOneClass ? deviceClass : "" });
}

/**
 * The locale key of what an ingredient takes ("ein Bewegungsmelder", "eine Entität", "eine Zahl",
 * "eigene Schritte"; "Geräte" for a field of several).
 */
export function selectorWordKey(ingredient: Ingredient): string {
  const thing = thingWordKey(ingredient);
  if (thing) return thing;
  const { kind } = ingredient.selector;
  if (LIST_WORDS.has(kind) && isMultiple(ingredient.selector)) return `blueprints.things.${kind}`;
  // Also a list of texts, which is typed as YAML: "ein Text" would be one
  if (ingredient.field === FIELD_KIND.yaml) return "blueprints.selector.object";
  return `blueprints.selector.${WORDS.has(kind) ? kind : "text"}`;
}

/** A value of an ingredient in words, the way the flow view shows values; "" for none. */
export function valueText({
  ingredient,
  value,
  entityNames,
  texts,
  fromHelper,
  fromConditional,
  ownSteps,
  yamlLines,
}: {
  ingredient: Ingredient;
  value: unknown;
  entityNames: Record<string, string>;
  texts: FlowTexts;
  /** "aus „{name}“" for a helper in place of the value; without it the value is shown as it is. */
  fromHelper?: (name: string) => string;
  /** "Je nachdem (3 Fälle)" for rows of conditions (D1); without it the formula as it is. */
  fromConditional?: (cases: number) => string;
  /** "2 eigene Schritte" for a place of own steps (0.17 point 6). */
  ownSteps?: (count: number) => string;
  /** "3 Zeilen YAML" for a value typed as YAML (0.17 point 6). */
  yamlLines?: (count: number) => string;
}): string {
  if (isEmptyFor({ ...ingredient, value })) return "";
  if (ingredient.field === FIELD_KIND.slot && ownSteps) return ownSteps(listOfSteps(value).length);
  if (ingredient.field === FIELD_KIND.yaml && yamlLines) {
    // An empty mapping (a usual default, `{}`) says nothing, like an empty list
    if (isRecord(value) && Object.keys(value).length === 0) return "";
    return yamlLines(writeYaml(value).trimEnd().split("\n").length);
  }
  const helperId = fromHelper ? helperIdOf({ field: ingredient.field, value }) : null;
  if (helperId && fromHelper) return fromHelper(entityNames[helperId] ?? helperId);
  const conditional = fromConditional ? readSimpleConditional(value) : null;
  if (conditional && fromConditional) return fromConditional(conditional.rows.length + 1);
  return formatValue({
    value,
    selector: { [ingredient.selector.kind]: ingredient.selector.options },
    entityNames,
    texts,
  });
}
