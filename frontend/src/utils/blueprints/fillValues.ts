import { FIELD_KIND } from "@/core/blueprints/import/blueprintFormat";
import type { DeviceFacts, EntityFacts } from "@/core/blueprints/import/selectors";
import type { HomeFacts } from "@/core/blueprints/form/formModel";
import {
  hiddenIngredients,
  INGREDIENT_ROLE,
  type Ingredient,
  type Recipe,
} from "@/core/blueprints/recipe/recipe";
import { isMultiple } from "@/core/blueprints/import/selectors";
import { isEmptyValue, isRecord, type Raw } from "@/core/blueprints/import/tree";
import type { DeviceOption } from "@/services/blueprintsService";
import type { EntityOption } from "@/types/editor";
import { shownUnit, type TimeUnitWords } from "@/utils/timeUnit";

import {
  excludedNameList,
  TARGET_KEY_OF,
  targetEntityIds,
  targetIdsAt,
  targetNameList,
  targetWith,
  targetWithout,
  withEntityId,
  type TargetWords,
  type ThingKind,
} from "./targetValue";

/**
 * Values of a blueprint while filling it in (0.17 scene A3) or changing them (A4), in the shape HA
 * stores them: an entity field holds an ID or a list, a target `{ entity_id: [...], area_id: … }`
 * (`targetValue.ts`), a device field a device ID or a list.
 */

/** The entity or device IDs a thing value names, in order; of a target its entities. */
export function thingIds(value: unknown): string[] {
  if (typeof value === "string") return value ? [value] : [];
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === "string");
  return isRecord(value) ? targetEntityIds(value) : [];
}

const isTarget = (ingredient: Ingredient): boolean => ingredient.selector.kind === "target";

/** What a value takes: the thing and, for a target, its kind (a row of an area or a device, Fund 59). */
type ThingChange = { ingredient: Ingredient; value: unknown; id: string; kind?: ThingKind };

/** Whether the value names this thing; a target under the key of its kind. */
export function hasThing({ ingredient, value, id, kind = "entity" }: ThingChange): boolean {
  if (isTarget(ingredient)) return targetIdsAt(value, TARGET_KEY_OF[kind]).includes(id);
  return thingIds(value).includes(id);
}

/**
 * The value with one more thing: a single field takes it instead, a list adds it once; among
 * entities `all` and `none` stand alone (Fund 102).
 */
export function withThing({ ingredient, value, id, kind = "entity" }: ThingChange): unknown {
  if (isTarget(ingredient)) return targetWith({ value, key: TARGET_KEY_OF[kind], id });
  if (!isMultiple(ingredient.selector)) return id;
  const ids = thingIds(value);
  if (ingredient.selector.kind === "entity") return withEntityId(ids, id);
  return ids.includes(id) ? ids : [...ids, id];
}

/** The value without this thing; undefined when nothing is left (HA then takes the default). */
export function withoutThing({ ingredient, value, id, kind = "entity" }: ThingChange): unknown {
  if (isTarget(ingredient)) return targetWithout({ value, key: TARGET_KEY_OF[kind], id });
  const next = thingIds(value).filter((item) => item !== id);
  if (next.length === 0) return undefined;
  return isMultiple(ingredient.selector) ? next : next[0];
}

/** Whether the ingredient is a thing the list column offers (entity, device, target). */
export function isPickable(ingredient: Ingredient): boolean {
  return (
    ingredient.field === FIELD_KIND.thing &&
    ["entity", "device", "target"].includes(ingredient.selector.kind)
  );
}

/** Fields typed right in their tile; the list column only says so. */
const TYPED_FIELDS: ReadonlySet<string> = new Set([
  FIELD_KIND.number,
  FIELD_KIND.boolean,
  FIELD_KIND.text,
  FIELD_KIND.time,
  FIELD_KIND.duration,
  FIELD_KIND.formula,
]);

/** Whether the ingredient's value is typed in its tile (a number, a time, a text, a switch). */
export function isTypedIngredient(ingredient: Ingredient): boolean {
  return TYPED_FIELDS.has(ingredient.field);
}

/** The home as `buildForm` and the candidates need it, from the app's entity and device lists. */
export function homeFactsOf({
  entities,
  devices,
  areaIds,
}: {
  entities: readonly EntityOption[];
  devices: readonly DeviceOption[];
  areaIds: string[];
}): HomeFacts {
  const entityFacts: EntityFacts[] = entities.map((entity) => ({
    entityId: entity.entityId,
    deviceClass: entity.deviceClass,
    integration: entity.integration ?? null,
    deviceId: entity.deviceId,
    areaId: entity.areaId,
    ...(entity.memberClasses !== undefined ? { memberClasses: entity.memberClasses } : {}),
  }));
  const byDevice = new Map<string, EntityFacts[]>();
  for (const facts of entityFacts) {
    if (facts.deviceId)
      byDevice.set(facts.deviceId, [...(byDevice.get(facts.deviceId) ?? []), facts]);
  }
  const deviceFacts: DeviceFacts[] = devices.map((device) => ({
    id: device.deviceId,
    manufacturer: device.manufacturer,
    model: device.model,
    modelId: device.modelId,
    integrations: device.integrations,
    entities: byDevice.get(device.deviceId) ?? [],
    areaId: device.areaId,
  }));
  return { entities: entityFacts, devices: deviceFacts, areaIds };
}

/** The choices of a select field: plain values or `{ value, label }`. */
export function selectOptions(ingredient: Ingredient): { value: string; label: string }[] {
  const options = isRecord(ingredient.selector.options) ? ingredient.selector.options.options : [];
  if (!Array.isArray(options)) return [];
  return options.flatMap((option: unknown) => {
    if (typeof option === "string") return [{ value: option, label: option }];
    if (isRecord(option) && typeof option.value === "string") {
      return [
        {
          value: option.value,
          label: typeof option.label === "string" ? option.label : option.value,
        },
      ];
    }
    return [];
  });
}

/** A number option of the selector (min, max, step), when it is one. */
export function numberOption(ingredient: Ingredient, name: string): number | undefined {
  const options = ingredient.selector.options;
  const value = isRecord(options) ? options[name] : undefined;
  return typeof value === "number" ? value : undefined;
}

/** The unit a number field names (`unit_of_measurement`), a unit of time in the app's words; or "". */
export function unitOf(ingredient: Ingredient, words: TimeUnitWords): string {
  const options = ingredient.selector.options;
  const unit = isRecord(options) ? options.unit_of_measurement : undefined;
  return typeof unit === "string" ? shownUnit(unit, words) : "";
}

/** The most names the hint of a tile lists; a longer list ends with "+ n". */
export const FULL_NAMES_MAX = 20;

/** Names in one line: two and "+ 2" on a tile, all of them (`isFull`) in the hint on hovering. */
export function nameList({
  names,
  isFull,
  more,
}: {
  names: readonly string[];
  isFull: boolean;
  /** "+ {count}" in the UI language. */
  more: (count: number) => string;
}): string {
  const limit = isFull ? FULL_NAMES_MAX : 2;
  const shown = names.slice(0, limit).join(", ");
  return names.length > limit ? `${shown} ${more(names.length - limit)}` : shown;
}

/**
 * Things by name: "Licht Keller, Licht Flur + 2"; "" for none. A target names its devices, areas,
 * floors and labels too, and what it leaves out: "Küche, ohne Nachtlicht". `isFull` names them all for the
 * hint on hovering (the tile shows two and "+ 2"); a very long list stops at `FULL_NAMES_MAX`
 * names and counts the rest ("+ 7").
 */
export function thingText({
  value,
  more,
  except,
  isFull = false,
  ...words
}: TargetWords & {
  /** All names instead of two and a count. */
  isFull?: boolean;
  value: unknown;
  /** "+ {count}" in the UI language. */
  more: (count: number) => string;
  /** "ohne {names}" in the UI language. */
  except: (names: string) => string;
}): string {
  const listText = (names: string[]): string => nameList({ names, isFull, more });
  const taken = listText(targetNameList({ value, ...words }));
  const left = listText(excludedNameList({ value, ...words }));
  return [taken, left && except(left)].filter((part) => part !== "").join(", ");
}

/** The first required ingredient that is shown and still empty: where a new form marks. */
export function firstOpenKey({ recipe, values }: { recipe: Recipe; values: Raw }): string | null {
  const hidden = hiddenIngredients({ recipe, values });
  const open = recipe.ingredients.find(
    (item) =>
      item.role === INGREDIENT_ROLE.required &&
      !hidden.has(item.key) &&
      isEmptyValue(values[item.key] ?? null),
  );

  return open?.key ?? null;
}
