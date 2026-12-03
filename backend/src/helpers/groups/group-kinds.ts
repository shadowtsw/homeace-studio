/**
 * The kinds of group helpers HomeAce Studio knows: those of HA 2026.11 and 2026.12. Older versions
 * offer fewer (2025.8 has no calendar and valve); a kind a newer HA adds is not offered until it is
 * known here.
 */
export const GROUP_KINDS = [
  "binary_sensor",
  "button",
  "calendar",
  "cover",
  "event",
  "fan",
  "light",
  "lock",
  "media_player",
  "notify",
  "sensor",
  "switch",
  "valve",
] as const;

export type GroupKind = (typeof GROUP_KINDS)[number];

export const isGroupKind = (value: unknown): value is GroupKind =>
  GROUP_KINDS.some((kind) => kind === value);

/** The kinds to offer: those of HA's menu (`menu_options`) that HomeAce Studio knows, in HA's order. */
export function offeredKinds(menuOptions: unknown): GroupKind[] {
  return Array.isArray(menuOptions) ? menuOptions.filter(isGroupKind) : [];
}

/**
 * How a sensor group combines its members' values: the types of HA 2026.12, in the order of its form
 * (`_STATISTIC_MEASURES` of HA's group sensor). Older versions offer fewer (2025.8 has no
 * first_available); one a newer HA adds is not offered until it is known here.
 */
export const SENSOR_GROUP_TYPES = [
  "last",
  "first_available",
  "max",
  "mean",
  "median",
  "min",
  "product",
  "range",
  "stdev",
  "sum",
] as const;

export type SensorGroupType = (typeof SENSOR_GROUP_TYPES)[number];

const isSensorGroupType = (value: unknown): value is SensorGroupType =>
  SENSOR_GROUP_TYPES.some((type) => type === value);

/** The types to offer: those of HA's form that HomeAce Studio knows, in HA's order. */
export function offeredSensorTypes(formOptions: readonly string[]): SensorGroupType[] {
  return formOptions.filter(isSensorGroupType);
}
