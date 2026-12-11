import { ENTITY_ID_PATTERN, entityIdsIn } from "./entity-ids";

describe("entityIdsIn", () => {
  it("reads a single ID, a list and comma-separated text", () => {
    expect(entityIdsIn("light.kitchen")).toEqual(["light.kitchen"]);
    expect(entityIdsIn(["light.a", " switch.b "])).toEqual(["light.a", "switch.b"]);
    expect(entityIdsIn("light.a, light.b ,light.c")).toEqual(["light.a", "light.b", "light.c"]);
  });

  it("skips templates, other values and invalid IDs", () => {
    expect(entityIdsIn(["light.a", "{{ trigger.entity_id }}", 3, null, "Light.B"])).toEqual([
      "light.a",
    ]);
    // Commas only separate in text, not inside a list item
    expect(entityIdsIn(["light.a, light.b"])).toEqual([]);
    expect(entityIdsIn(undefined)).toEqual([]);
    expect(entityIdsIn({ entity_id: "light.a" })).toEqual([]);
    expect(entityIdsIn("")).toEqual([]);
  });
});

describe("ENTITY_ID_PATTERN", () => {
  it("takes a whole entity ID and nothing else", () => {
    expect(ENTITY_ID_PATTERN.test("sensor.living_room_2")).toBe(true);
    expect(ENTITY_ID_PATTERN.test("3d_printer.nozzle")).toBe(true);
    expect(ENTITY_ID_PATTERN.test("Light.kitchen")).toBe(false);
    expect(ENTITY_ID_PATTERN.test("light.kitchen.extra")).toBe(false);
    expect(ENTITY_ID_PATTERN.test("light.")).toBe(false);
    expect(ENTITY_ID_PATTERN.test(" light.kitchen")).toBe(false);
  });
});
