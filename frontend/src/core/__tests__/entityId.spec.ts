// Copied from core/__tests__/entityId.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import {
  ENTITY_ID,
  ENTITY_ID_AFTER_STATES,
  ENTITY_ID_IN_QUOTES,
  ENTITY_ID_IN_TEXT,
  ENTITY_ID_MAX_LENGTH,
  SERVICE_NAME,
  SHARED_ENTITIES,
  isPossibleEntityId,
} from "../entityId";

describe("ENTITY_ID", () => {
  it("takes a whole entity ID and nothing else", () => {
    expect(ENTITY_ID.test("sensor.living_room_2")).toBe(true);
    expect(ENTITY_ID.test("Light.kitchen")).toBe(false);
    expect(ENTITY_ID.test("light.kitchen.extra")).toBe(false);
    expect(ENTITY_ID.test("light.")).toBe(false);
    expect(ENTITY_ID.test(" light.kitchen")).toBe(false);
  });

  it("starts the domain with a letter, so a number is never an ID", () => {
    expect(ENTITY_ID.test("20.5")).toBe(false);
    expect(ENTITY_ID.test("1.5")).toBe(false);
    expect(ENTITY_ID.test("3d_printer.nozzle")).toBe(false);
  });
});

describe("isPossibleEntityId", () => {
  it("takes every ID HA can have, a domain with a digit first too", () => {
    expect(isPossibleEntityId("light.kitchen")).toBe(true);
    expect(isPossibleEntityId("sensor.1st_floor")).toBe(true);
    expect(isPossibleEntityId("3d_printer.nozzle")).toBe(true);
    expect(isPossibleEntityId("input_boolean.a_b")).toBe(true);
  });

  it("takes HA's longest ID and refuses one character more", () => {
    const longest = `light.${"a".repeat(ENTITY_ID_MAX_LENGTH - "light.".length)}`;
    expect(longest).toHaveLength(255);
    expect(isPossibleEntityId(longest)).toBe(true);
    expect(isPossibleEntityId(`${longest}a`)).toBe(false);
  });

  it("refuses anything HA could not have", () => {
    for (const value of [
      "light_kitchen",
      "light.",
      ".kitchen",
      "Light.kitchen",
      "light.kitchen.extra",
      "light.kitchen/../x",
      "light.küche",
      "light.kitchen ",
      "light.kitchen\n",
      "",
      42,
      null,
      ["light.kitchen"],
    ]) {
      expect(isPossibleEntityId(value)).toBe(false);
    }
  });
});

describe("the patterns inside a text", () => {
  it("finds IDs in quotes and after states.", () => {
    expect([..."a 'light.a' b \"light.b\" 21.5".matchAll(ENTITY_ID_IN_QUOTES)].length).toBe(2);
    expect([..."states.sensor.x + 1".matchAll(ENTITY_ID_AFTER_STATES)][0]?.[1]).toBe("sensor.x");
    expect([..."at light.a and 21.5".matchAll(ENTITY_ID_IN_TEXT)].map((m) => m[1])).toEqual([
      "light.a",
    ]);
  });
});

describe("SERVICE_NAME and SHARED_ENTITIES", () => {
  it("names a service apart from an entity ID", () => {
    expect(SERVICE_NAME.test("notify.mobile_app_phone")).toBe(true);
    expect(SERVICE_NAME.test("{{ template }}")).toBe(false);
  });

  it("holds the entities every home has", () => {
    expect([...SHARED_ENTITIES].sort()).toEqual(["sun.sun", "zone.home"]);
  });
});
