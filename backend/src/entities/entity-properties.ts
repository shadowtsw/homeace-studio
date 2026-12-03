import type { HaDevice, HaEntityRegistryEntry, HaState } from "../ha/ha.types";

/**
 * What HomeAce Studio shows and lets the user change about a plain entity (a light, a sensor …).
 * Pure functions; the rules follow HA's own entity settings (frontend `entity-registry-settings-editor.ts`,
 * read on 03.12.2026) and the measurements in docs/ha-compatibility.md.
 *
 * Never part of anything here: the registry field `options` as a whole. It can hold the default code of
 * a lock or an alarm panel.
 */

/**
 * "Show as": HA offers only the device classes of the same group, so a door contact can become a window
 * but not a smoke detector (the words for its states must fit). After HA's `OVERRIDE_DEVICE_CLASSES`.
 */
export const DEVICE_CLASS_GROUPS: Readonly<Record<string, readonly (readonly string[])[]>> = {
  cover: [
    [
      "awning",
      "blind",
      "curtain",
      "damper",
      "door",
      "garage",
      "gate",
      "shade",
      "shutter",
      "window",
    ],
  ],
  binary_sensor: [
    ["lock"],
    ["window", "door", "garage_door", "opening"],
    ["battery", "battery_charging"],
    ["cold", "gas", "heat"],
    ["running", "motion", "moving", "occupancy", "presence", "vibration"],
    ["power", "plug", "light"],
    ["smoke", "safety", "glass_break", "sound", "problem", "tamper", "carbon_monoxide", "moisture"],
    ["connectivity"],
    ["update"],
  ],
};

/** Domains whose unit can be changed (`options.<domain>.unit_of_measurement`). */
export const UNIT_DOMAINS = ["sensor", "number"] as const;
export type UnitDomain = (typeof UNIT_DOMAINS)[number];

/** Domain with decimal places (`options.sensor.display_precision`). */
export const PRECISION_DOMAIN = "sensor";
export const PRECISION_MIN = 0;
export const PRECISION_MAX = 6;

/** Sensor device classes whose state is not a number. */
const NON_NUMERIC_SENSOR_CLASSES = new Set(["date", "enum", "timestamp"]);

/** The option keys HomeAce Studio writes; everything else in a domain's options stays as HA has it. */
export const OPTION_KEY = {
  unit: "unit_of_measurement",
  precision: "display_precision",
} as const;

/** Who switched it off or hid it: only "user" can be set back to "user" (HA refuses the others). */
export type RegistryFlagBy = "user" | "integration" | "device" | "config_entry" | "other" | null;

export type EntityDisplay = {
  /** The chosen device class, else the integration's; null when it has none. */
  deviceClass: string | null;
  /** True when the user changed the device class (null in HA means "the integration's"). */
  isDeviceClassChanged: boolean;
  /** What "Show as" may offer; empty when HA offers no choice for it. */
  deviceClassChoices: string[];
  /** The unit it is shown in now; null without a unit. */
  unit: string | null;
  /** Units it can be shown in; empty when the unit cannot be changed. Filled by the service. */
  unitChoices: string[];
  /** Decimal places; null means HA's default. */
  precision: number | null;
  /** HA's suggestion for the decimal places, shown as "default (2)". */
  suggestedPrecision: number | null;
  canSetPrecision: boolean;
};

/** One entity as its detail view shows it. */
export type EntityProperties = {
  entityId: string;
  domain: string;
  /** False for entities without a registry entry (YAML without unique_id, `sun.sun` …). */
  isInRegistry: boolean;
  /** The name set by the user; null means the integration's (or the device's). */
  name: string | null;
  /** What the integration calls it; null for a sensor named like its device. */
  originalName: string | null;
  /** The name HA shows (friendly name); the entity ID when HA has none. */
  displayName: string;
  icon: string | null;
  originalIcon: string | null;
  deviceId: string | null;
  deviceName: string | null;
  /** The device's own area (or its parent's); null without a device or area. */
  deviceAreaId: string | null;
  /** How many entities of the device follow the device's area, this one included. */
  deviceEntityCount: number;
  /** Its own area; null means "the device's". */
  areaId: string | null;
  /**
   * Whether it has a name of its own. Since HA 2026.11 an entity without one cannot have an area of its
   * own. An estimate (docs/ha-compatibility.md); HA's answer decides.
   */
  hasOwnName: boolean;
  labelIds: string[];
  aliases: string[];
  isHidden: boolean;
  hiddenBy: RegistryFlagBy;
  isDisabled: boolean;
  disabledBy: RegistryFlagBy;
  /** Whether "enabled" can be switched now: not while its device or integration is off. */
  canEnable: boolean;
  display: EntityDisplay;
  isFavorite: boolean;
  note: string | null;
};

const KNOWN_FLAGS = new Set(["user", "integration", "device", "config_entry"]);

export function flagBy(value: string | null | undefined): RegistryFlagBy {
  if (!value) return null;
  return KNOWN_FLAGS.has(value) ? (value as RegistryFlagBy) : "other";
}

export function domainOf(entityId: string): string {
  return entityId.split(".")[0] ?? "";
}

export type HasOwnNameOptions = {
  entry: Pick<HaEntityRegistryEntry, "name" | "original_name" | "device_id">;
  /** The device's name as HA shows it; null without a device. */
  deviceName: string | null;
};

/**
 * Without a device every entity has its own name. With one: a name set by the user, or an integration
 * name that is not just the device's.
 */
export function hasOwnName({ entry, deviceName }: HasOwnNameOptions): boolean {
  if (!entry.device_id) return true;
  if (entry.name?.trim()) return true;

  const original = entry.original_name?.trim();
  if (!original) return false;

  return deviceName === null || original.toLocaleLowerCase() !== deviceName.toLocaleLowerCase();
}

export type DeviceClassChoicesOptions = {
  domain: string;
  /** The integration's device class; the user's choice when the integration has none. */
  deviceClass: string | null;
  platform?: string;
  configEntryId?: string | null;
};

/** The device classes "Show as" may offer: the group of its current one, like HA. */
export function deviceClassChoices({
  domain,
  deviceClass,
  platform,
  configEntryId,
}: DeviceClassChoicesOptions): string[] {
  const groups = DEVICE_CLASS_GROUPS[domain];
  if (!groups || !deviceClass) return [];
  // HA changes these in the template's own options, not here
  if (domain === "binary_sensor" && platform === "template" && configEntryId) return [];

  const group = groups.find((members) => members.includes(deviceClass));
  return group && group.length > 1 ? [...group] : [];
}

export type CanSetPrecisionOptions = {
  domain: string;
  deviceClass: string | null;
  state: HaState | undefined;
};

/** Like HA: sensors with a numeric device class, a unit or a state class. */
export function canSetPrecision({ domain, deviceClass, state }: CanSetPrecisionOptions): boolean {
  if (domain !== PRECISION_DOMAIN) return false;
  if (deviceClass && !NON_NUMERIC_SENSOR_CLASSES.has(deviceClass)) return true;

  const attributes = state?.attributes ?? {};
  return Boolean(attributes.unit_of_measurement || attributes.state_class);
}

export function isUnitDomain(domain: string): domain is UnitDomain {
  return (UNIT_DOMAINS as readonly string[]).includes(domain);
}

/** A whole number of decimal places within HA's range, or null for HA's default. */
export function isPrecision(value: unknown): value is number | null {
  return (
    value === null ||
    (Number.isInteger(value) &&
      (value as number) >= PRECISION_MIN &&
      (value as number) <= PRECISION_MAX)
  );
}

export type MergeDisplayOptions = {
  /** The domain's options as HA has them now (HA replaces them as a whole). */
  current: Record<string, unknown> | undefined;
  /** undefined leaves the unit, null goes back to HA's. */
  unit?: string | null;
  /** undefined leaves the decimal places, null goes back to HA's default. */
  precision?: number | null;
};

/**
 * The options of one domain to write back: what HA has, with the unit and decimal places changed. HA
 * drops the decimal places when the unit changes and only the unit is sent, so both always go along.
 */
export function mergeDisplayOptions({
  current,
  unit,
  precision,
}: MergeDisplayOptions): Record<string, unknown> {
  const merged: Record<string, unknown> = { ...current };

  if (unit !== undefined) {
    if (unit === null) delete merged[OPTION_KEY.unit];
    else merged[OPTION_KEY.unit] = unit;
  }
  if (precision !== undefined) merged[OPTION_KEY.precision] = precision;

  return merged;
}

/** A number, or null when it is missing or not a whole number. */
function wholeNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) ? value : null;
}

export type ToEntityPropertiesOptions = {
  entityId: string;
  /** From `config/entity_registry/get`; undefined without a registry entry. */
  entry: HaEntityRegistryEntry | undefined;
  state: HaState | undefined;
  device: HaDevice | undefined;
  deviceName: string | null;
  deviceAreaId: string | null;
  deviceEntityCount: number;
  isFavorite: boolean;
  note: string | null;
};

/** The properties of one entity, without `options` (see top of file). */
export function toEntityProperties({
  entityId,
  entry,
  state,
  device,
  deviceName,
  deviceAreaId,
  deviceEntityCount,
  isFavorite,
  note,
}: ToEntityPropertiesOptions): EntityProperties {
  const domain = domainOf(entityId);
  const friendlyName = state?.attributes.friendly_name;
  const stateUnit = state?.attributes.unit_of_measurement;
  const stateClass = state?.attributes.device_class;
  const deviceClass =
    entry?.device_class ??
    entry?.original_device_class ??
    (typeof stateClass === "string" ? stateClass : null);
  const sensorOptions = entry?.options?.[PRECISION_DOMAIN];
  const disabledBy = flagBy(entry?.disabled_by);
  const hiddenBy = flagBy(entry?.hidden_by);

  return {
    entityId,
    domain,
    isInRegistry: entry !== undefined,
    name: entry?.name ?? null,
    originalName: entry?.original_name ?? null,
    displayName: typeof friendlyName === "string" ? friendlyName : (entry?.name ?? entityId),
    icon: entry?.icon ?? null,
    originalIcon: entry?.original_icon ?? null,
    deviceId: device?.id ?? null,
    deviceName,
    deviceAreaId,
    deviceEntityCount,
    areaId: entry?.area_id ?? null,
    hasOwnName: entry ? hasOwnName({ entry, deviceName }) : true,
    labelIds: entry?.labels ?? [],
    aliases: (entry?.aliases ?? []).filter((alias): alias is string => typeof alias === "string"),
    isHidden: hiddenBy !== null,
    hiddenBy,
    isDisabled: disabledBy !== null,
    disabledBy,
    canEnable: disabledBy !== "device" && disabledBy !== "config_entry",
    display: {
      deviceClass,
      isDeviceClassChanged: Boolean(entry?.device_class),
      deviceClassChoices: entry
        ? deviceClassChoices({
            domain,
            deviceClass: entry.original_device_class ?? entry.device_class ?? null,
            platform: entry.platform,
            configEntryId: entry.config_entry_id,
          })
        : [],
      unit: typeof stateUnit === "string" ? stateUnit : null,
      unitChoices: [],
      precision: wholeNumber(sensorOptions?.[OPTION_KEY.precision]),
      suggestedPrecision: wholeNumber(sensorOptions?.suggested_display_precision),
      canSetPrecision: entry !== undefined && canSetPrecision({ domain, deviceClass, state }),
    },
    isFavorite,
    note,
  };
}
