import { describe, expect, it } from "vitest";

import { thingsIn } from "@/core/blueprints/recipe";

import { thingIdOf, thingName, thingNames } from "../thingNames";

const names = {
  "light.living_room_floor_lamp": "Floor lamp",
  "light.kitchen": "Kitchen",
  demo_device_ceiling_light: "Ceiling light",
  demo_device_floor_lamp: "Floor lamp",
  kitchen: "Kitchen",
};
const sameName = ({ kind, name }: { kind: string; name: string }) =>
  `${name} (${kind === "device" ? "Gerät" : "Bereich"})`;

describe("names of the things of a flow (Blueprint daraus machen, 0.17 demo finding 5)", () => {
  it("names a device and an area by their name, not by their ID", () => {
    expect(
      thingName({ thing: { kind: "device", value: "demo_device_ceiling_light" }, names }),
    ).toBe("Ceiling light");
    expect(thingName({ thing: { kind: "area", value: "kitchen" }, names })).toBe("Kitchen");
    // The home has no name for it: the ID stays readable
    expect(thingName({ thing: { kind: "device", value: "gone" }, names })).toBe("gone");
  });

  it("adds the kind to a device or area named like another thing, never to the entity", () => {
    // "Floor lamp follows the ceiling light" from the demo: device blocks with their entities
    const things = thingsIn({
      triggers: [
        { trigger: "device", device_id: "demo_device_ceiling_light", domain: "light", type: "x" },
      ],
      conditions: [
        {
          condition: "device",
          device_id: "demo_device_floor_lamp",
          domain: "light",
          entity_id: "light.living_room_floor_lamp",
          type: "is_off",
        },
      ],
      actions: [
        { action: "light.turn_on", target: { area_id: "kitchen" } },
        { action: "light.turn_on", target: { entity_id: "light.kitchen" } },
      ],
    });
    const named = thingNames({ things, names, sameName });

    expect(things.map((thing) => named.get(thingIdOf(thing)))).toEqual([
      "Ceiling light",
      "Floor lamp (Gerät)",
      "Floor lamp",
      "Kitchen",
      "Kitchen",
    ]);
  });

  it("adds the kind to an area named like an entity", () => {
    const things = [
      { kind: "area" as const, value: "kitchen" },
      { kind: "entity" as const, value: "light.kitchen" },
    ];
    const named = thingNames({ things, names, sameName });

    expect([...named.values()]).toEqual(["Kitchen (Bereich)", "Kitchen"]);
  });

  it("leaves two entities of the same name as they are", () => {
    const things = [
      { kind: "entity" as const, value: "light.a" },
      { kind: "entity" as const, value: "light.b" },
    ];
    const named = thingNames({ things, names: { "light.a": "Lamp", "light.b": "Lamp" }, sameName });

    expect([...named.values()]).toEqual(["Lamp", "Lamp"]);
  });
});
