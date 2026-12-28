import type { HaEntityRegistryEntry } from "../../ha/ha.types";
import type { FakeHaData } from "./data";
import { domainOf } from "./shared";

/** Factors from the base unit, for the units the demo offers (`DISPLAY_UNITS`). */
const UNIT_FACTORS: Record<string, number> = { W: 1, kW: 1000, Wh: 1, kWh: 1000, MWh: 1_000_000 };

/** The units a device class can be shown in, like `sensor/device_class_convertible_units`. */
export const DISPLAY_UNITS: Record<string, string[]> = {
  power: ["W", "kW"],
  energy: ["Wh", "kWh", "MWh"],
};

/** Like HA: a new unit converts the state; decimal places only change what HA shows. */
export function applyDisplay({
  ha,
  entry,
}: {
  ha: FakeHaData;
  entry: HaEntityRegistryEntry;
}): void {
  const state = ha.states.get(entry.entity_id);
  const domain = domainOf(entry.entity_id);
  const unit = entry.options?.[domain]?.unit_of_measurement;
  if (!state || typeof unit !== "string") return;

  const from = String(state.attributes.unit_of_measurement ?? "");
  const value = Number(state.state);
  const factorFrom = UNIT_FACTORS[from];
  const factorTo = UNIT_FACTORS[unit];
  if (factorFrom && factorTo && Number.isFinite(value)) {
    state.state = String((value * factorFrom) / factorTo);
  }
  state.attributes.unit_of_measurement = unit;
}
