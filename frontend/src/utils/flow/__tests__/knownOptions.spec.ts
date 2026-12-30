import { describe, expect, it } from "vitest";

import type { EntityOption, StateSource } from "@/types/editor";

import { areOptionsKnown, missingOptionOf } from "../knownOptions";

const entities = [
  { entityId: "input_select.phase", name: "Tagesphase", options: ["wach", "schlafen"] },
  { entityId: "input_select.flur", name: "Flurphase", options: ["wach", "abend"] },
  {
    entityId: "climate.bad",
    name: "Heizung",
    options: ["off", "heat"],
    attributeValues: { fan_mode: ["low"] },
  },
  {
    entityId: "media_player.radio",
    name: "Radio",
    options: null,
    attributeValues: { source: ["AUX"] },
  },
  { entityId: "sensor.text", name: "Text", options: null },
] as EntityOption[];

const of = (...entityIds: string[]): StateSource => ({ entityIds });
const known = (source: StateSource) => areOptionsKnown({ of: source, entities });
const missing = (value: unknown, source: StateSource) =>
  missingOptionOf({ value, of: source, entities });

describe("areOptionsKnown", () => {
  it("is true where every target lists what it takes", () => {
    expect(known(of("input_select.phase"))).toBe(true);
    expect(known(of("input_select.phase", "input_select.flur"))).toBe(true);
    expect(known({ entityIds: ["climate.bad"], attribute: "fan_mode" })).toBe(true);
  });

  it("is false where HA itself does not check the value, whatever is listed", () => {
    // A TV takes the ID of an app as its source, "!com.netflix.ninja", and lists only some
    expect(known({ entityIds: ["media_player.radio"], attribute: "source" })).toBe(false);
    // An own script takes any value
    expect(known({ entityIds: ["input_select.phase"], isUnchecked: true })).toBe(false);
  });

  it("is false with a target nobody can list", () => {
    expect(known(of())).toBe(false);
    expect(known(of("input_select.phase", "sensor.text"))).toBe(false);
    expect(known(of("input_select.gone"))).toBe(false);
    expect(known({ entityIds: ["input_select.phase"], isOpen: true })).toBe(false);
    expect(known({ entityIds: [], places: [["input_select"]] })).toBe(false);
    // Whoever fills the blueprint in may take another thing than the ingredient's default
    expect(known({ entityIds: ["input_select.phase"], isDefault: true })).toBe(false);
    expect(areOptionsKnown({ of: of("input_select.phase"), entities: [] })).toBe(false);
  });
});

describe("missingOptionOf", () => {
  it("names the first target without the option", () => {
    const both = of("input_select.phase", "input_select.flur");

    expect(missing("wach", both)).toBeNull();
    expect(missing("abend", both)).toEqual({ value: "abend", name: "Tagesphase" });
    expect(missing("schlafen", both)).toEqual({ value: "schlafen", name: "Flurphase" });
    expect(missing(5, of("input_select.phase"))).toEqual({ value: "5", name: "Tagesphase" });
  });

  it("says nothing about formulas, ingredients and lists not loaded", () => {
    const one = of("input_select.phase");

    expect(missing("{{ states('sensor.text') }}", one)).toBeNull();
    expect(missing("homeace_input.phase", one)).toBeNull();
    expect(missing("", one)).toBeNull();
    expect(missing(undefined, one)).toBeNull();
    expect(missing("abend", of("sensor.text"))).toBeNull();
    expect(missingOptionOf({ value: "abend", of: one, entities: [] })).toBeNull();
  });

  it("says nothing about an ingredient's default and the value of an own script", () => {
    const source = of("input_select.phase");

    expect(missing("abend", { ...source, isDefault: true })).toBeNull();
    expect(missing("abend", { ...source, isUnchecked: true })).toBeNull();
  });

  it("says nothing where HA itself does not check the value", () => {
    const source: StateSource = { entityIds: ["media_player.radio"], attribute: "source" };
    const fan: StateSource = { entityIds: ["climate.bad"], attribute: "fan_mode" };

    expect(missing("Phono", source)).toBeNull();
    expect(missing("turbo", fan)).toEqual({ value: "turbo", name: "Heizung" });
  });
});
