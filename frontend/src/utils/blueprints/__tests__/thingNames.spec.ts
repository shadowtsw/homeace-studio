import { describe, expect, it } from "vitest";

import { thingsIn } from "@/core/blueprints/recipe/recipe";

import { thingIdOf, thingName, thingNames } from "../thingNames";

const names = {
  "light.living_room_floor_lamp": "Floor lamp",
  "light.kitchen": "Kitchen",
  demo_device_ceiling_light: "Ceiling light",
  demo_device_floor_lamp: "Floor lamp",
  kitchen: "Kitchen",
};
const words = {
  kind: ({ kind, name }: { kind: string; name: string }) =>
    `${name} (${kind === "device" ? "Gerät" : "Bereich"})`,
  area: ({ isDevice, name, area }: { isDevice: boolean; name: string; area: string }) =>
    isDevice ? `${name} (Gerät, ${area})` : `${name} (${area})`,
  number: ({ name, number }: { name: string; number: number }) => `${name} ${number}`,
  list: ({ domain, count }: { domain: string | null; count: number }) =>
    `${count} ${domain === "light" ? "Lampen" : "Entitäten"}`,
};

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
    // A device and an entity of the same name at different places (a device block next to its
    // entity keeps the device fixed, Demo-Fund 1, so it would not be a thing)
    const things = thingsIn({
      triggers: [
        { trigger: "device", device_id: "demo_device_ceiling_light", domain: "light", type: "x" },
        { trigger: "device", device_id: "demo_device_floor_lamp", domain: "light", type: "x" },
      ],
      conditions: [{ condition: "state", entity_id: "light.living_room_floor_lamp", state: "off" }],
      actions: [
        { action: "light.turn_on", target: { area_id: "kitchen" } },
        { action: "light.turn_on", target: { entity_id: "light.kitchen" } },
      ],
    });
    const named = thingNames({ things, names, words });

    expect(things.map((thing) => named.get(thingIdOf(thing)))).toEqual([
      "Ceiling light",
      "Floor lamp (Gerät)",
      "Floor lamp",
      "Kitchen",
      // The area target and the entity: no area known here, so a number
      "Kitchen 2",
    ]);
  });

  it("adds the kind to an area named like an entity", () => {
    const things = [
      { kind: "area" as const, value: "kitchen" },
      { kind: "entity" as const, value: "light.kitchen" },
    ];
    const named = thingNames({ things, names, words });

    expect([...named.values()]).toEqual(["Kitchen (Bereich)", "Kitchen"]);
  });

  it("tells two entities of the same name apart by their area, else by a number (question b)", () => {
    const lamps = { "light.a": "Floor lamp", "light.b": "Floor lamp", "light.c": "Floor lamp" };
    const areas: Record<string, string> = { "light.a": "Wohnzimmer", "light.b": "Schlafzimmer" };
    const things = Object.keys(lamps).map((value) => ({ kind: "entity" as const, value }));
    const areaOf = ({ value }: { value: unknown }) => areas[String(value)] ?? null;

    expect([...thingNames({ things, names: lamps, areaOf, words }).values()]).toEqual([
      "Floor lamp (Wohnzimmer)",
      "Floor lamp (Schlafzimmer)",
      "Floor lamp",
    ]);
    // No area known: numbered from the second on
    expect([...thingNames({ things, names: lamps, words }).values()]).toEqual([
      "Floor lamp",
      "Floor lamp 2",
      "Floor lamp 3",
    ]);
  });

  it("numbers the same area, gives a device kind and area, and never takes a name in use", () => {
    const named = thingNames({
      things: [
        { kind: "device", value: "dev_a" },
        { kind: "device", value: "dev_b" },
        { kind: "entity", value: "light.a" },
        { kind: "entity", value: "light.b" },
        { kind: "entity", value: "light.two" },
      ],
      names: {
        dev_a: "Lamp",
        dev_b: "Lamp",
        "light.a": "Lamp",
        "light.b": "Lamp",
        "light.two": "Lamp 2",
      },
      areaOf: ({ kind }) => (kind === "device" ? "Flur" : null),
      words,
    });

    expect([...named.values()]).toEqual([
      "Lamp (Gerät, Flur)",
      "Lamp (Gerät, Flur) 2",
      "Lamp",
      "Lamp 3",
      "Lamp 2",
    ]);
  });

  it("names a list of entities by kind and count, not by its first one (R36-9)", () => {
    // Review "Zwei Stehlampen": one lamp alone and both as a list, then a list of mixed kinds
    const things = thingsIn({
      actions: [
        { action: "light.turn_on", target: { entity_id: "light.living_room_floor_lamp" } },
        {
          action: "light.turn_off",
          target: { entity_id: ["light.living_room_floor_lamp", "light.kitchen"] },
        },
        {
          action: "homeassistant.turn_off",
          target: { entity_id: ["light.kitchen", "switch.fan"] },
        },
        { action: "light.toggle", target: { entity_id: ["light.kitchen", "light.hall"] } },
      ],
    });
    const named = thingNames({ things, names, words });

    expect(things.map((thing) => named.get(thingIdOf(thing)))).toEqual([
      "Floor lamp",
      "2 Lampen",
      "2 Entitäten",
      // Two lists of two lamps: told apart by number like any other name
      "2 Lampen 2",
    ]);
  });
});
