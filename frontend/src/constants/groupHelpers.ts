/**
 * Group helpers: the kinds HomeAce Studio knows (backend/src/helpers/groups/group-kinds.ts), what
 * each takes as members (HA's own form, group/config_flow.py), and their fields.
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

/** The domains HA lets into a group of each kind. The backend checks against HA's form again. */
export const GROUP_MEMBER_DOMAINS: Record<GroupKind, readonly string[]> = {
  binary_sensor: ["binary_sensor"],
  button: ["button", "input_button"],
  calendar: ["calendar"],
  cover: ["cover"],
  event: ["event"],
  fan: ["fan"],
  light: ["light"],
  lock: ["lock"],
  media_player: ["media_player"],
  notify: ["notify"],
  sensor: ["sensor", "number", "input_number"],
  switch: ["switch"],
  valve: ["valve"],
};

/** Kinds with HA's field "Alle Entitäten" (on only when all members are on). */
export const GROUP_KINDS_WITH_ALL: readonly GroupKind[] = ["binary_sensor", "light", "switch"];

/**
 * How a sensor group combines its members' values: the types of HA 2026.12, in the order of its
 * form (`_STATISTIC_MEASURES` of HA's group sensor). The choice shows what this HA's form offers
 * (useSensorGroupTypes, older versions lack first_available); this list is only the fallback.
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

/** At most this many members go to HA at once (backend MAX_GROUP_MEMBERS). */
export const MAX_GROUP_MEMBERS = 500;

/** The settings of a group helper, as `GET /api/helpers/:id/group` has them. */
export type GroupSettings = {
  /** Entity IDs in their order; also those HA no longer has, as long as they are stored. */
  members: string[];
  hideMembers: boolean;
  /** Binary sensor, light, switch only. */
  all?: boolean;
  /** Sensor only: how the values are combined. */
  type?: string;
  /** Sensor only: leave out values that are no number. */
  ignoreNonNumeric?: boolean;
};

/** Icon of a group helper in the "+ Neu" menu and the new-helper dialog. */
export const GROUP_ICON = "mdi-group";

/** The list row and the detail of the group being started, before it exists in HA. */
export const NEW_GROUP_ID = "homeace:new-group";
