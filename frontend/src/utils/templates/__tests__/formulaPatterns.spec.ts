import { describe, expect, it } from "vitest";

import {
  closestEntityId,
  distanceBetween,
  entityIdsIn,
  knownEntitiesOf,
  readFormula,
  replaceEntityId,
  snippetFor,
  snippetKindOf,
  unknownEntityIdsIn,
} from "../formulaPatterns";

describe("readFormula (0.17 #7)", () => {
  it.each([
    ["{{ states('sensor.t') | float }}", { kind: "value", entityId: "sensor.t" }],
    ['{{states("input_number.soll")|float}}', { kind: "value", entityId: "input_number.soll" }],
    ["  {{  states( 'sensor.t' )  |  float  }}  ", { kind: "value", entityId: "sensor.t" }],
    [
      "{{ is_state('binary_sensor.door', 'on') }}",
      { kind: "state", entityId: "binary_sensor.door", state: "on" },
    ],
    [
      '{{ is_state("light.flur", "off") }}',
      { kind: "state", entityId: "light.flur", state: "off" },
    ],
  ])("reads %s as a pattern", (text, pattern) => {
    expect(readFormula(text)).toEqual(pattern);
  });

  it.each([
    "{{ states('sensor.t') | float + 1 }}",
    "{{ states('sensor.t') | float(0) }}",
    "{{ states('sensor.t') }}",
    "{{ is_state('light.a', 'playing') }}",
    "{{ is_state('light.a', \"on') }}",
    "Es sind {{ states('sensor.t') | float }} Grad",
    "{% if is_state('light.a', 'on') %}an{% endif %}",
    "sensor.t",
  ])("leaves any other formula alone: %s", (text) => {
    expect(readFormula(text)).toBeNull();
  });

  it("takes only text", () => {
    expect(readFormula(21)).toBeNull();
    expect(readFormula(null)).toBeNull();
  });
});

describe("entityIdsIn", () => {
  it("finds quoted IDs and states.x.y, each once, in their order", () => {
    const text =
      "{{ states('sensor.b') | float + states.sensor.a.state | float + state_attr(\"climate.k\", 'x') + states('sensor.b') }}";
    expect(entityIdsIn(text)).toEqual(["sensor.b", "sensor.a", "climate.k"]);
  });

  it("does not take numbers, filters or words for IDs", () => {
    expect(entityIdsIn("{{ (21.5 | round(1)) ~ '1.5' ~ 'on' ~ states.sensor }}")).toEqual([]);
  });
});

describe("unknownEntityIdsIn", () => {
  const known = knownEntitiesOf(["sensor.a", "binary_sensor.fenster_arbeitszimmer"]);

  it("names the IDs of known domains HA does not have", () => {
    const text =
      "{{ is_state('binary_sensor.fenster_arbeitszimer', 'off') and states('sensor.a') }}";
    expect(unknownEntityIdsIn({ text, known })).toEqual(["binary_sensor.fenster_arbeitszimer"]);
  });

  it("leaves text of domains HA has none of alone (a file name)", () => {
    expect(unknownEntityIdsIn({ text: "{{ 'image.png' }}", known })).toEqual([]);
  });
});

describe("closestEntityId", () => {
  const ids = ["binary_sensor.fenster_arbeitszimmer", "sensor.buero", "sensor.bad"];

  it("finds the ID a typo means", () => {
    expect(closestEntityId({ id: "binary_sensor.fenster_arbeitszimer", ids })).toBe(
      "binary_sensor.fenster_arbeitszimmer",
    );
  });

  it("guesses nothing when nothing is close or two are equally close", () => {
    expect(closestEntityId({ id: "sensor.kueche_temperatur", ids })).toBeNull();
    expect(closestEntityId({ id: "sensor.bao", ids: ["sensor.bad", "sensor.bau"] })).toBeNull();
  });

  it("counts letters like Levenshtein", () => {
    expect(distanceBetween("kitten", "sitting")).toBe(3);
    expect(distanceBetween("", "abc")).toBe(3);
    expect(distanceBetween("same", "same")).toBe(0);
  });
});

describe("replaceEntityId", () => {
  it("replaces the ID where it stands as one, keeping quotes and the rest", () => {
    const text = "{{ states(\"sensor.bauro\") ~ states.sensor.bauro.state ~ 'sensor.bauro_x' }}";
    expect(replaceEntityId({ text, from: "sensor.bauro", to: "sensor.buero" })).toBe(
      "{{ states(\"sensor.buero\") ~ states.sensor.buero.state ~ 'sensor.bauro_x' }}",
    );
  });
});

describe("snippetFor (owner 09.12.)", () => {
  const entity = (entityId: string, state: string, unit: string | null = null) => ({
    entityId,
    domain: entityId.split(".")[0] ?? "",
    state,
    unit,
  });

  it.each([
    [entity("sensor.t", "21.5", "°C"), "number"],
    [entity("sensor.count", "3"), "number"],
    [entity("input_number.soll", "21"), "number"],
    [entity("binary_sensor.door", "off"), "onOff"],
    [entity("input_boolean.urlaub", "on"), "onOff"],
    [entity("light.flur", "unavailable"), "onOff"],
    [entity("sensor.wetter", "sonnig"), "text"],
    [entity("person.tim", "home"), "text"],
    [entity("input_select.modus", "Nacht"), "text"],
  ])("reads %o as %s", (option, kind) => {
    expect(snippetKindOf(option)).toBe(kind);
  });

  it("writes a number, on/off or the state, with {{ }} only into an empty formula", () => {
    expect(snippetFor({ entityId: "sensor.t", kind: "number", isEmpty: true })).toBe(
      "{{ states('sensor.t') | float }}",
    );
    expect(snippetFor({ entityId: "light.a", kind: "onOff", isEmpty: false })).toBe(
      "is_state('light.a', 'on')",
    );
    expect(snippetFor({ entityId: "person.tim", kind: "text", isEmpty: false })).toBe(
      "states('person.tim')",
    );
  });

  it("writes what readFormula reads back as the same pattern", () => {
    const value = snippetFor({ entityId: "sensor.t", kind: "number", isEmpty: true });
    const onOff = snippetFor({ entityId: "light.a", kind: "onOff", isEmpty: true });
    expect(readFormula(value)).toEqual({ kind: "value", entityId: "sensor.t" });
    expect(readFormula(onOff)).toEqual({ kind: "state", entityId: "light.a", state: "on" });
  });
});
