import { describe, expect, it } from "vitest";

import type { EntityOption } from "@/types/editor";

import { stateSuggestions } from "../stateSuggestions";
import type { StateLookup } from "../stateWords";

const entity = (entityId: string, overrides: Partial<EntityOption>): EntityOption =>
  ({ entityId, domain: entityId.split(".")[0], state: "", options: null, ...overrides }) as never;

const entities = [
  entity("light.flur", { state: "unavailable" }),
  entity("climate.bad", {
    state: "heat",
    options: ["off", "heat"],
    attributeValues: { fan_mode: ["auto_low", "auto_high"] },
  }),
  entity("climate.flur", { state: "off", options: ["off", "heat"] }),
  entity("input_select.modus", { state: "Urlaub", options: ["Alltag", "Urlaub"] }),
  entity("sensor.text", { state: "offen" }),
  entity("input_text.pin", { state: "", isStateHidden: true }),
];

const lookup: StateLookup = {
  words: {
    "climate:fan_mode": { auto: "Auto", high: "Hoch" },
    "timer:editable": { true: "Ja", false: "Nein" },
  },
  attributes: {},
  placesOf: () => [],
};

const suggest = (
  entityIds: string[],
  options: Partial<Parameters<typeof stateSuggestions>[0]> = {},
) => stateSuggestions({ of: { entityIds }, entities, lookup, ...options });

describe("stateSuggestions", () => {
  it("offers what an entity can be, else the usual states of its kind, and what it is now", () => {
    expect(suggest(["input_select.modus"])).toEqual(["Alltag", "Urlaub"]);
    expect(suggest(["climate.bad"])).toEqual(["off", "heat"]);
    expect(suggest(["light.flur"])).toEqual(["on", "off", "unavailable"]);
    expect(suggest(["sensor.text"])).toEqual(["offen"]);
    expect(suggest(["light.flur", "climate.bad"])).toEqual(["on", "off", "unavailable", "heat"]);
  });

  it("suggests nothing for a password helper, whose value stays hidden", () => {
    expect(suggest(["input_text.pin"])).toEqual([]);
  });

  it("leaves out what HA hides", () => {
    expect(suggest(["light.flur"], { hidden: ["unavailable", "unknown"] })).toEqual(["on", "off"]);
  });

  it("goes by the kinds of entities where none are named", () => {
    const of = { entityIds: [], domains: ["light", "switch"] };

    expect(suggest([], { of })).toEqual(["on", "off"]);
    expect(suggest([], { of, isOwnOnly: true })).toEqual([]);
  });

  it("offers only what the entity itself has where anything else would fail", () => {
    expect(suggest(["climate.bad"], { isOwnOnly: true })).toEqual(["off", "heat"]);
    expect(suggest(["light.flur"], { isOwnOnly: true })).toEqual([]);
  });

  it("offers for an attribute what the entity lists, never its states", () => {
    const of = { entityIds: ["climate.bad"], attribute: "fan_mode" };

    expect(suggest([], { of })).toEqual(["auto_low", "auto_high"]);
    expect(suggest([], { of, isOwnOnly: true })).toEqual(["auto_low", "auto_high"]);
    expect(suggest([], { of: { ...of, attribute: "temperature" } })).toEqual([]);
  });

  it("offers for an attribute without a list what HA has words for, unless it could fail", () => {
    const of = { entityIds: ["climate.flur"], attribute: "fan_mode" };

    expect(suggest([], { of })).toEqual(["auto", "high"]);
    expect(suggest([], { of, isOwnOnly: true })).toEqual([]);
    // "true" and "false" are no text in HA, so as text they would never match
    expect(suggest([], { of: { entityIds: ["timer.x"], attribute: "editable" } })).toEqual([]);
  });
});
