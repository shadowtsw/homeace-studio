// Copied from core/blueprints/import/selectors.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { FIELD_KIND, type FieldKind, type Selector } from "./blueprintFormat";
import { classFits } from "./groupClasses";
import { isEmptyValue, isRecord, own, type Raw } from "./tree";

/**
 * HA's selectors (46 in 2026.12) grouped by the field HomeAce shows for them. Every selector not
 * named here gets the YAML field: nothing is lost, it is only less comfortable.
 */
const FIELD_OF_SELECTOR: Record<string, FieldKind> = {
  entity: FIELD_KIND.thing,
  device: FIELD_KIND.thing,
  target: FIELD_KIND.thing,
  area: FIELD_KIND.thing,
  floor: FIELD_KIND.thing,
  label: FIELD_KIND.thing,
  number: FIELD_KIND.number,
  boolean: FIELD_KIND.boolean,
  text: FIELD_KIND.text,
  icon: FIELD_KIND.text,
  select: FIELD_KIND.select,
  time: FIELD_KIND.time,
  date: FIELD_KIND.time,
  datetime: FIELD_KIND.time,
  duration: FIELD_KIND.duration,
  color_rgb: FIELD_KIND.color,
  color_temp: FIELD_KIND.color,
  template: FIELD_KIND.formula,
  action: FIELD_KIND.slot,
  condition: FIELD_KIND.slot,
  trigger: FIELD_KIND.slot,
  object: FIELD_KIND.yaml,
};

/** Selectors whose value is something of the home: never "fest" in a recipe (dummy version 65). */
export const THING_SELECTORS: ReadonlySet<string> = new Set(
  Object.entries(FIELD_OF_SELECTOR)
    .filter(([, field]) => field === FIELD_KIND.thing)
    .map(([kind]) => kind),
);

/** An input without a selector: HA shows a text field and takes any value. */
const NO_SELECTOR: Selector = { kind: "", options: {} };

/**
 * The selector of an input definition: `{ entity: { … } }` → `{ kind: "entity", options }`. Null when
 * it is not a mapping with exactly one key (the gate refuses those).
 */
export function readSelector(value: unknown): Selector | null {
  if (value === undefined || value === null) return NO_SELECTOR;
  if (!isRecord(value)) return null;
  const kinds = Object.keys(value);
  if (kinds.length !== 1) return null;

  const kind = kinds[0] ?? "";
  const options = own(value, kind);
  return { kind, options: isRecord(options) ? options : {} };
}

/** The kind of field the form shows for a selector; one without a field of its own gets the YAML field. */

export function fieldOf(selector: Selector): FieldKind {
  if (selector.kind === "") return FIELD_KIND.text;
  // A list of texts: one line would show none of it and replace all of it with what is typed
  if (selector.kind === "text" && isMultiple(selector)) return FIELD_KIND.yaml;
  return FIELD_OF_SELECTOR[selector.kind] ?? FIELD_KIND.yaml;
}

/** Whether HA's field takes a list (`multiple: true`; a target always can). */
export function isMultiple(selector: Selector): boolean {
  return selector.kind === "target" || own(selector.options, "multiple") === true;
}

/** The keys a target names things by: one ID or a list each. */
export const TARGET_KEYS = ["entity_id", "device_id", "area_id", "floor_id", "label_id"] as const;

/** A target that names nothing: none of its keys holds an ID (`{ entity_id: [] }`). */
export function isEmptyTarget(target: Raw): boolean {
  return TARGET_KEYS.every((key) => isEmptyValue(own(target, key)));
}

/** A value beside the selector and the default of the input it is for (none: required). */
export type InputValue = { selector: Selector; default?: unknown; value: unknown };

/**
 * A choice of several with nothing ticked although the default ticks something: an answer of its
 * own. Left out, HA would take the default, and what was taken out would be back.
 */
export function isNoneChosen({ selector, default: fallback, value }: InputValue): boolean {
  if (selector.kind !== "select" || !isMultiple(selector) || isEmptyValue(fallback)) return false;
  return Array.isArray(value) && value.length === 0;
}

/**
 * Whether a value gives an input of this selector nothing: the rule for every value
 * (`isEmptyValue`), a target only when it names nothing (one with just a label or a floor is filled
 * in), and a choice of several not when nothing is ticked on purpose (`isNoneChosen`).
 */
export function isEmptyFor({ selector, default: fallback, value }: InputValue): boolean {
  if (isNoneChosen({ selector, default: fallback, value })) return false;
  if (isEmptyValue(value)) return true;
  return selector.kind === "target" && isRecord(value) && isEmptyTarget(value);
}

/**
 * The values without empty ones (null, "", [], {}, and a target that names nothing; `isEmptyFor`),
 * as HomeAce stores them for HA: the same rule as the form's, so a tile never says "default" while
 * HA is sent something else (0.17.1, counter-review finding 6).
 */
export function withoutEmptyValues({
  values,
  inputs,
}: {
  values: Raw;
  /** Undefined while the blueprint cannot be read. */
  inputs: readonly { key: string; selector: Selector; default?: unknown }[] | undefined;
}): Raw {
  const inputOf = new Map(inputs?.map((input) => [input.key, input]));
  const isEmpty = (key: string, value: unknown): boolean => {
    const input = inputOf.get(key);
    return input ? isEmptyFor({ ...input, value }) : isEmptyValue(value);
  };
  return Object.fromEntries(Object.entries(values).filter(([key, value]) => !isEmpty(key, value)));
}

// ---- Filters -----------------------------------------------------------------------------------

/** What an entity must be; an empty list allows any. */
export type EntityFilter = {
  domains: string[];
  deviceClasses: string[];
  integrations: string[];
  /** HA's names of features ("light.LightEntityFeature.TRANSITION"); not checked by HomeAce. */
  supportedFeatures: string[];
};

/** What a device must be; `entities` lists what one of its entities must be (any of them). */
export type DeviceFilter = {
  integrations: string[];
  manufacturers: string[];
  models: string[];
  modelIds: string[];
  entities: EntityFilter[];
};

/** Everything a thing input allows; an empty list allows any of that kind. */
export type ThingFilter = {
  entities: EntityFilter[];
  devices: DeviceFilter[];
};

const textList = (value: unknown): string[] =>
  (Array.isArray(value) ? value : [value]).filter(
    (item): item is string => typeof item === "string",
  );

/** HA takes one filter or a list of them; old blueprints write the fields on the selector itself. */
const filterList = (value: unknown): Raw[] =>
  (Array.isArray(value) ? value : [value]).filter(isRecord);

function readEntityFilter(raw: Raw): EntityFilter {
  return {
    domains: textList(own(raw, "domain")),
    deviceClasses: textList(own(raw, "device_class")),
    integrations: textList(own(raw, "integration")),
    supportedFeatures: textList(own(raw, "supported_features")),
  };
}

function readDeviceFilter(raw: Raw, entityRaw: unknown): DeviceFilter {
  return {
    integrations: textList(own(raw, "integration")),
    manufacturers: textList(own(raw, "manufacturer")),
    models: textList(own(raw, "model")),
    modelIds: textList(own(raw, "model_id")),
    entities: filterList(entityRaw).map(readEntityFilter),
  };
}

const ENTITY_FILTER_KEYS = ["domain", "device_class", "integration", "supported_features"];
const DEVICE_FILTER_KEYS = ["integration", "manufacturer", "model", "model_id"];

const hasAnyKey = (raw: Raw, keys: string[]): boolean => keys.some((key) => key in raw);

/**
 * What a thing input allows, from the new form (`filter: [ … ]`) and the old one (fields on the
 * selector). Area, floor and label filter by what is in them; HomeAce reads their entity and device
 * filters the same way.
 */
export function readThingFilter(selector: Selector): ThingFilter {
  const { kind, options } = selector;

  if (kind === "entity") {
    const filters = filterList(own(options, "filter"));
    const legacy = hasAnyKey(options, ENTITY_FILTER_KEYS) ? [options] : [];
    return { entities: [...filters, ...legacy].map(readEntityFilter), devices: [] };
  }
  if (kind === "device") {
    const filters = filterList(own(options, "filter"));
    const legacy = hasAnyKey(options, DEVICE_FILTER_KEYS) ? [options] : [];
    const entityRaw = own(options, "entity");
    const devices = [...filters, ...legacy].map((raw) => readDeviceFilter(raw, entityRaw));
    const onlyEntities = devices.length === 0 && entityRaw !== undefined;
    return {
      entities: [],
      devices: onlyEntities ? [readDeviceFilter({}, entityRaw)] : devices,
    };
  }
  return {
    entities: filterList(own(options, "entity")).map(readEntityFilter),
    devices: filterList(own(options, "device")).map((raw) => readDeviceFilter(raw, undefined)),
  };
}

/** One entity of the home as a filter needs it. */
export type EntityFacts = {
  entityId: string;
  deviceClass: string | null;
  /** The integration that provides it (the entity registry's `platform`). */
  integration: string | null;
  deviceId: string | null;
  /** Its own area, else its device's; null when it belongs to none. */
  areaId?: string | null;
  /**
   * A group only: the device classes of the members HA runs, through groups inside it (one without
   * a class of its own); an entry is null for a member without a class. Null: HA shows no members
   * right now. Left out for everything that is no group.
   */
  memberClasses?: readonly (string | null)[] | null;
};

/** One device of the home as a filter needs it. */
export type DeviceFacts = {
  id: string;
  manufacturer: string | null;
  model: string | null;
  modelId: string | null;
  /** The integrations of its entities and config entries. */
  integrations: string[];
  /** Its entities. */
  entities: EntityFacts[];
  areaId?: string | null;
};

const allows = (list: string[], value: string | null): boolean =>
  list.length === 0 || (value !== null && list.includes(value));

const domainOf = (entityId: string): string => entityId.split(".")[0] ?? "";

/** Whether an entity passes the filter of an entity selector (domain, device class, integration). */

export function matchesEntityFilter(entity: EntityFacts, filter: EntityFilter): boolean {
  return (
    allows(filter.domains, domainOf(entity.entityId)) &&
    classFits(entity, filter.deviceClasses) &&
    allows(filter.integrations, entity.integration)
  );
}

/** Whether a device passes the filter of a device selector (integration, maker, model, model number). */

export function matchesDeviceFilter(device: DeviceFacts, filter: DeviceFilter): boolean {
  const ownFits =
    (filter.integrations.length === 0 ||
      filter.integrations.some((integration) => device.integrations.includes(integration))) &&
    allows(filter.manufacturers, device.manufacturer) &&
    allows(filter.models, device.model) &&
    allows(filter.modelIds, device.modelId);
  const entitiesFit =
    filter.entities.length === 0 ||
    device.entities.some((entity) =>
      filter.entities.some((entityFilter) => matchesEntityFilter(entity, entityFilter)),
    );
  return ownFits && entitiesFit;
}

/** An entity fits an entity input: no filter, or one of the filters fits. */
export function entityFits(entity: EntityFacts, filter: ThingFilter): boolean {
  return (
    filter.entities.length === 0 ||
    filter.entities.some((entityFilter) => matchesEntityFilter(entity, entityFilter))
  );
}

/** A device fits a device input: no filter, or one of the filters fits. */
export function deviceFits(device: DeviceFacts, filter: ThingFilter): boolean {
  return (
    filter.devices.length === 0 ||
    filter.devices.some((deviceFilter) => matchesDeviceFilter(device, deviceFilter))
  );
}
