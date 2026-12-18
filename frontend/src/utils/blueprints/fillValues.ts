import { FIELD_KIND } from "@/core/blueprints/import/blueprintFormat";
import type { DeviceFacts, EntityFacts } from "@/core/blueprints/import/selectors";
import type { HomeFacts } from "@/core/blueprints/form/formModel";
import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import { isMultiple } from "@/core/blueprints/import/selectors";
import { isRecord, type Raw } from "@/core/blueprints/import/tree";
import type { DeviceOption } from "@/services/blueprintsService";
import type { EntityOption } from "@/types/editor";
import { shownUnit, type TimeUnitWords } from "@/utils/timeUnit";

/**
 * Values of a blueprint while filling it in (0.17 scene A3) or changing them (A4), in the shape HA
 * stores them: an entity field holds an ID or a list, a target `{ entity_id: [...] }`, a device
 * field a device ID or a list.
 */

/** The entity or device IDs a thing value names, in order. */
export function thingIds(value: unknown): string[] {
  if (typeof value === "string") return value ? [value] : [];
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === "string");
  if (isRecord(value)) {
    return [...thingIds(value.entity_id), ...thingIds(value.device_id), ...thingIds(value.area_id)];
  }
  return [];
}

/** Whether the ingredient takes devices (a device field) rather than entities. */
export function takesDevices(ingredient: Ingredient): boolean {
  return ingredient.selector.kind === "device";
}

/** The value with one more thing: a single field takes it instead, a list adds it once. */
export function withThing({
  ingredient,
  value,
  id,
}: {
  ingredient: Ingredient;
  value: unknown;
  id: string;
}): unknown {
  const ids = thingIds(value);
  const many = isMultiple(ingredient.selector) || ingredient.selector.kind === "target";
  let next = [id];
  if (many) next = ids.includes(id) ? ids : [...ids, id];
  return shaped({ ingredient, ids: next });
}

/** The value without this thing; undefined when nothing is left (HA then takes the default). */
export function withoutThing({
  ingredient,
  value,
  id,
}: {
  ingredient: Ingredient;
  value: unknown;
  id: string;
}): unknown {
  const next = thingIds(value).filter((item) => item !== id);
  return next.length === 0 ? undefined : shaped({ ingredient, ids: next });
}

function shaped({ ingredient, ids }: { ingredient: Ingredient; ids: string[] }): unknown {
  if (ingredient.selector.kind === "target") return { entity_id: ids };
  if (isMultiple(ingredient.selector)) return ids;
  return ids[0];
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

const pad = (part: number): string => String(part).padStart(2, "0");

/** A duration as "h:mm:ss" for its input: HA stores `{ hours, minutes, seconds }` or a text. */
export function durationText(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number") return durationText({ seconds: value });
  if (!isRecord(value)) return "";
  const part = (name: string): number =>
    typeof value[name] === "number" ? (value[name] as number) : 0;
  const total =
    part("days") * 86400 + part("hours") * 3600 + part("minutes") * 60 + part("seconds");
  const hours = Math.floor(total / 3600);
  return `${hours}:${pad(Math.floor((total % 3600) / 60))}:${pad(Math.floor(total % 60))}`;
}

/** "h:mm:ss", "mm:ss" or plain seconds as HA's duration; null when it is none of these. */
export function parseDuration(text: string): Raw | null {
  const parts = text.trim().split(":");
  if (parts.length > 3 || parts.some((part) => !/^\d+$/.test(part))) return null;
  const [seconds = 0, minutes = 0, hours = 0] = parts.map(Number).reverse();
  return { hours, minutes, seconds };
}

/** Things by name: "Licht Keller, Licht Flur + 2"; "" for none. */
export function thingText({
  value,
  names,
  more,
}: {
  value: unknown;
  names: Record<string, string>;
  /** "+ {count}" in the UI language. */
  more: (count: number) => string;
}): string {
  const ids = thingIds(value);
  const shown = ids.slice(0, 2).map((id) => names[id] ?? id);
  return ids.length > 2 ? `${shown.join(", ")} ${more(ids.length - 2)}` : shown.join(", ");
}
