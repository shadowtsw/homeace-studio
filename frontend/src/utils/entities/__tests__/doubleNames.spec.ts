import { describe, expect, it } from "vitest";

import { doubleNameIdsOf } from "../doubleNames";

const entity = (entityId: string, name: string) => ({ entityId, name });

describe("doubleNameIdsOf", () => {
  it("names both entities that share a full name", () => {
    const ids = doubleNameIdsOf([
      entity("sensor.thermostat_mitte_temperatur", "Thermostat Mitte Temperatur"),
      entity("sensor.thermostat_mitte_temperatur_2", "Thermostat Mitte Temperatur"),
      entity("sensor.thermostat_mitte_battery", "Thermostat Mitte Batterie"),
    ]);

    expect([...ids].sort()).toEqual([
      "sensor.thermostat_mitte_temperatur",
      "sensor.thermostat_mitte_temperatur_2",
    ]);
  });

  it("names every one of three with the same name, across domains", () => {
    const ids = doubleNameIdsOf([
      entity("media_player.tv", "TV"),
      entity("remote.tv", "TV"),
      entity("switch.tv", "TV"),
    ]);

    expect(ids.size).toBe(3);
  });

  it("tells names apart that differ only in upper and lower case", () => {
    const ids = doubleNameIdsOf([entity("light.flur", "Flur"), entity("light.flur_2", "flur")]);

    expect(ids.size).toBe(0);
  });

  it("ignores spaces around a name", () => {
    const ids = doubleNameIdsOf([entity("light.flur", "Flur"), entity("light.flur_2", " Flur  ")]);

    expect([...ids].sort()).toEqual(["light.flur", "light.flur_2"]);
  });

  it("is empty when every name stands alone, and for no entities", () => {
    expect(doubleNameIdsOf([entity("light.flur", "Flur"), entity("light.bad", "Bad")]).size).toBe(
      0,
    );
    expect(doubleNameIdsOf([]).size).toBe(0);
  });

  it("reads runs of blanks inside a name as one, as a page shows them", () => {
    const ids = doubleNameIdsOf([
      entity("sensor.a", "Thermostat  Mitte Temperatur"),
      entity("sensor.b", "Thermostat Mitte\u00a0 Temperatur"),
      entity("sensor.c", "Thermostat\tMitte Temperatur"),
    ]);

    expect(ids.size).toBe(3);
  });

  it("keeps spaces inside a name", () => {
    const ids = doubleNameIdsOf([entity("light.a", "Flur Licht"), entity("light.b", "FlurLicht")]);

    expect(ids.size).toBe(0);
  });
});
