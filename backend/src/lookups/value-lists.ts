import { asRecord } from "../common/utils/record";
import type { HaState } from "../ha/ha.types";

const STATE = "_";
const DEFAULT_STATE_LIST = "options";

/**
 * Which attribute of an entity lists what its state ("_") or another attribute can be. Their names
 * follow no rule, so they are written down; HA's own editor has the same table.
 */
const VALUE_LISTS: Record<string, Record<string, string>> = {
  climate: {
    _: "hvac_modes",
    fan_mode: "fan_modes",
    preset_mode: "preset_modes",
    swing_mode: "swing_modes",
    swing_horizontal_mode: "swing_horizontal_modes",
  },
  cover: { speed: "supported_speeds" },
  event: { event_type: "event_types" },
  fan: { preset_mode: "preset_modes" },
  humidifier: { mode: "available_modes" },
  light: { effect: "effect_list", color_mode: "supported_color_modes" },
  media_player: { sound_mode: "sound_mode_list", source: "source_list" },
  remote: { current_activity: "activity_list" },
  vacuum: { fan_speed: "fan_speed_list" },
  water_heater: { _: "operation_list", operation_mode: "operation_list" },
};

/**
 * At most this many values of one list: far more than a device has (a WLED light has about 200
 * effects), but a broken integration cannot send the browser endless ones.
 */
export const VALUE_LIST_MAX = 500;
/** Longer values are left out: HA's own limit for a state, and no device sends longer words. */
export const VALUE_MAX_LENGTH = 255;

/** A list of texts, short ones only and not too many; null when it is no list of texts. */
function stringList(value: unknown): string[] | null {
  if (!Array.isArray(value) || !value.every((item) => typeof item === "string")) return null;

  return value.filter((item) => item.length <= VALUE_MAX_LENGTH).slice(0, VALUE_LIST_MAX);
}

export type ValueListsOptions = {
  domain: string;
  attributes: HaState["attributes"];
};

/** The states an entity says it can have; null when it lists none. */
export function possibleStates({ domain, attributes }: ValueListsOptions): string[] | null {
  const list = VALUE_LISTS[domain]?.[STATE] ?? DEFAULT_STATE_LIST;

  return stringList(asRecord(attributes)[list]);
}

/** What an entity says its attributes can be, by attribute; without those it lists nothing for. */
export function possibleAttributeValues({
  domain,
  attributes,
}: ValueListsOptions): Record<string, string[]> {
  const lists = Object.entries(VALUE_LISTS[domain] ?? {}).filter(([name]) => name !== STATE);
  const values = lists.flatMap(([name, list]): [string, string[]][] => {
    const found = stringList(asRecord(attributes)[list]);

    return found ? [[name, found]] : [];
  });

  return Object.fromEntries(values);
}
