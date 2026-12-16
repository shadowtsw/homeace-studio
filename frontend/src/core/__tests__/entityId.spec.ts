// Copied from core/__tests__/entityId.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import {
  ENTITY_ID,
  ENTITY_ID_AFTER_STATES,
  ENTITY_ID_IN_QUOTES,
  ENTITY_ID_IN_TEXT,
  SERVICE_NAME,
  SHARED_ENTITIES,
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
