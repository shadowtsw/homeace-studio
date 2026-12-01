import { describe, expect, it } from "vitest";

import type { StateWords } from "@/types/editor";

import { stateOfWord, statesWithWords, stateWord, type StateLookup } from "../stateWords";

const words: StateWords = {
  sun: { above_horizon: "Über dem Horizont", below_horizon: "Unter dem Horizont" },
  light: { on: "Ein", off: "Aus" },
  binary_sensor: { on: "Ein", off: "Aus" },
  "binary_sensor.door": { on: "Geöffnet", off: "Geschlossen" },
  "binary_sensor.window": { on: "Geöffnet", off: "Geschlossen" },
  "hue.binary_sensor.contact": { on: "Offen gelassen" },
  climate: { heat: "Heizbetrieb", off: "Aus" },
  "climate:fan_mode": { auto: "Auto", high: "Hoch" },
  "demo.climate.ubercool:fan_mode": { auto_high: "Auto hoch" },
};

const PLACES: Record<string, string[]> = {
  "binary_sensor.tuer": ["binary_sensor.door"],
  "binary_sensor.fenster": ["binary_sensor.window"],
  "binary_sensor.hue": ["hue.binary_sensor.contact", "binary_sensor.door"],
  "climate.klima": ["demo.climate.ubercool"],
};

const placesOf = (entityId: string): string[] => PLACES[entityId] ?? [];
const lookup: StateLookup = { words, attributes: {}, placesOf };
const word = (state: string, ...entityIds: string[]) =>
  stateWord({ state, of: { entityIds }, lookup });

describe("stateWord", () => {
  it("looks at the integration, then at the device class, then at the domain, as HA does", () => {
    expect(word("below_horizon", "sun.sun")).toBe("Unter dem Horizont");
    expect(word("on", "binary_sensor.irgendeiner")).toBe("Ein");
    expect(word("on", "binary_sensor.tuer")).toBe("Geöffnet");
    expect(word("on", "binary_sensor.hue")).toBe("Offen gelassen");
    expect(word("off", "binary_sensor.hue")).toBe("Geschlossen");
  });

  it("has none for what HA has no word for, or an entity makes up", () => {
    expect(word("dimmed", "light.flur")).toBeNull();
    expect(word("Urlaub", "input_select.modus")).toBeNull();
    expect(word("constructor", "light.flur")).toBeNull();
    expect(word("on", "constructor.x")).toBeNull();
    expect(stateWord({ state: "on", of: { entityIds: [] }, lookup })).toBeNull();
  });

  it("names both words when the entities call the same state differently", () => {
    expect(word("on", "binary_sensor.tuer", "binary_sensor.fenster")).toBe("Geöffnet");
    expect(word("on", "binary_sensor.tuer", "light.flur")).toBe("Geöffnet / Ein");
    expect(word("heat", "light.flur", "climate.klima")).toBe("Heizbetrieb");
  });

  it("goes by the kinds of entities where none are named", () => {
    expect(stateWord({ state: "heat", of: { entityIds: [], domains: ["climate"] }, lookup })).toBe(
      "Heizbetrieb",
    );
  });

  it("keeps the values of an attribute apart from the states", () => {
    const of = { entityIds: ["climate.klima"], attribute: "fan_mode" };

    expect(stateWord({ state: "auto_high", of, lookup })).toBe("Auto hoch");
    expect(stateWord({ state: "high", of, lookup })).toBe("Hoch");
    expect(stateWord({ state: "heat", of, lookup })).toBeNull();
    expect(word("high", "climate.klima")).toBeNull();
  });
});

describe("stateOfWord", () => {
  it("finds the state somebody means who types its word", () => {
    const of = { entityIds: ["binary_sensor.tuer", "light.flur"] };

    expect(stateOfWord({ word: "geöffnet", of, lookup })).toBe("on");
    expect(stateOfWord({ word: "Aus", of, lookup })).toBe("off");
    expect(stateOfWord({ word: "Urlaub", of, lookup })).toBeNull();
    expect(stateOfWord({ word: "Auto hoch", of, lookup })).toBeNull();
  });
});

describe("statesWithWords", () => {
  it("lists what the most specific place has", () => {
    const attribute = "fan_mode";

    expect(statesWithWords({ of: { entityIds: ["climate.klima"], attribute }, lookup })).toEqual([
      "auto_high",
    ]);
    expect(statesWithWords({ of: { entityIds: ["climate.andere"], attribute }, lookup })).toEqual([
      "auto",
      "high",
    ]);
    expect(
      statesWithWords({ of: { entityIds: [], domains: ["climate"], attribute }, lookup }),
    ).toEqual(["auto", "high"]);
  });
});
