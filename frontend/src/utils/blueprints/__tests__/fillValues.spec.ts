import { describe, expect, it } from "vitest";

import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import type { DeviceOption } from "@/services/blueprintsService";
import type { EntityOption } from "@/types/editor";

import { candidatesFor, fitCountsFor, scopeOf } from "../fillCandidates";
import {
  firstOpenKey,
  homeFactsOf,
  FULL_NAMES_MAX,
  thingText,
  selectOptions,
  thingIds,
  withoutThing,
  withThing,
} from "../fillValues";

const ingredient = (selector: Ingredient["selector"], extra: Partial<Ingredient> = {}) =>
  ({
    key: "x",
    name: "X",
    description: "",
    selector,
    field: "thing",
    role: "required",
    section: null,
    ...extra,
  }) as Ingredient;

const entity = (entityId: string, extra: Partial<EntityOption> = {}) =>
  ({
    entityId,
    name: entityId,
    deviceClass: null,
    deviceId: null,
    areaId: null,
    categoryPath: null,
    ...extra,
  }) as EntityOption;

describe("fillValues", () => {
  const single = ingredient({ kind: "entity", options: {} });
  const many = ingredient({ kind: "entity", options: { multiple: true } });
  const target = ingredient({ kind: "target", options: {} });

  it("reads the IDs of every value shape HA stores", () => {
    expect(thingIds("light.a")).toEqual(["light.a"]);
    expect(thingIds(["light.a", 3, "light.b"])).toEqual(["light.a", "light.b"]);
    expect(thingIds({ entity_id: ["light.a"], device_id: "d1" })).toEqual(["light.a"]);
    expect(thingIds(undefined)).toEqual([]);
  });

  it("puts a thing in the shape of the field", () => {
    expect(withThing({ ingredient: single, value: "light.a", id: "light.b" })).toBe("light.b");
    expect(withThing({ ingredient: many, value: ["light.a"], id: "light.b" })).toEqual([
      "light.a",
      "light.b",
    ]);
    expect(withThing({ ingredient: many, value: ["light.a"], id: "light.a" })).toEqual(["light.a"]);
    expect(withThing({ ingredient: target, value: undefined, id: "light.a" })).toEqual({
      entity_id: ["light.a"],
    });
  });

  it("gives nothing back when the last thing goes", () => {
    expect(withoutThing({ ingredient: single, value: "light.a", id: "light.a" })).toBeUndefined();
    expect(
      withoutThing({ ingredient: many, value: ["light.a", "light.b"], id: "light.a" }),
    ).toEqual(["light.b"]);
  });

  it("reads select options as plain values or with labels", () => {
    const select = ingredient(
      { kind: "select", options: { options: ["a", { value: "b", label: "Bee" }, 5] } },
      { field: "select" },
    );
    expect(selectOptions(select)).toEqual([
      { value: "a", label: "a" },
      { value: "b", label: "Bee" },
    ]);
  });

  it("groups the entities of a device into the device's facts", () => {
    const home = homeFactsOf({
      entities: [entity("sensor.a", { deviceId: "d1", integration: "zha" })],
      devices: [
        {
          deviceId: "d1",
          name: "D",
          manufacturer: null,
          model: null,
          modelId: null,
          integrations: ["zha"],
          areaId: null,
          areaName: null,
        },
      ],
      areaIds: [],
    });
    expect(home.devices[0]?.entities.map((item) => item.entityId)).toEqual(["sensor.a"]);
    expect(home.entities[0]?.integration).toBe("zha");
  });

  it("hands on the classes of a group's members, and leaves the field out for the rest (0.17.3)", () => {
    const home = homeFactsOf({
      entities: [
        entity("binary_sensor.group", { memberClasses: ["motion", null] }),
        entity("binary_sensor.silent", { memberClasses: null }),
        entity("binary_sensor.plain"),
      ],
      devices: [],
      areaIds: [],
    });
    const factOf = (entityId: string) => home.entities.find((item) => item.entityId === entityId);

    expect(factOf("binary_sensor.group")?.memberClasses).toEqual(["motion", null]);
    expect(factOf("binary_sensor.silent")?.memberClasses).toBeNull();
    expect(factOf("binary_sensor.silent")).toHaveProperty("memberClasses");
    expect(factOf("binary_sensor.plain")).not.toHaveProperty("memberClasses");
  });
});

describe("fillCandidates", () => {
  const motion = ingredient({
    kind: "entity",
    options: { filter: { domain: "binary_sensor", device_class: "motion" } },
  });
  const entities = [
    entity("binary_sensor.cellar", { deviceClass: "motion", areaId: "cellar" }),
    entity("binary_sensor.hall", {
      deviceClass: "motion",
      areaId: "hall",
      categoryPath: "House/Hall",
    }),
    entity("binary_sensor.loose", { deviceClass: "motion" }),
    entity("light.cellar", { areaId: "cellar" }),
    entity("binary_sensor.door", { deviceClass: "door", areaId: "cellar" }),
  ];
  const devices: DeviceOption[] = [];
  const home = homeFactsOf({ entities, devices, areaIds: ["cellar", "hall"] });
  const run = (category: string, search = "") =>
    candidatesFor({
      ingredient: motion,
      entities,
      devices,
      home,
      scope: scopeOf(category),
      search,
    });

  it("reads the navigation's pick as a scope", () => {
    expect(scopeOf("__all")).toEqual({ kind: "all" });
    expect(scopeOf("__blueprints")).toEqual({ kind: "all" });
    expect(scopeOf("__uncategorized")).toEqual({ kind: "folder", path: null });
    expect(scopeOf("House/Hall")).toEqual({ kind: "folder", path: "House/Hall" });
  });

  it("offers what fits everywhere", () => {
    const found = run("__all");
    expect(found.here.map((row) => row.id)).toEqual([
      "binary_sensor.cellar",
      "binary_sensor.hall",
      "binary_sensor.loose",
    ]);
    expect(found.loose).toEqual([]);
    // Another class of the same kind on request; a light is another kind and stands nowhere (0.18)
    expect(found.others.map((row) => row.id)).toEqual(["binary_sensor.door"]);
  });

  it("narrows to a folder and keeps what belongs to no room below", () => {
    const found = run("House");
    expect(found.here.map((row) => row.id)).toEqual(["binary_sensor.hall"]);
    expect(found.loose.map((row) => row.id)).toEqual(["binary_sensor.loose"]);
    expect(found.fitCount).toBe(3);
  });

  it("finds by name", () => {
    expect(run("__all", "cell").here.map((row) => row.id)).toEqual(["binary_sensor.cellar"]);
  });

  it("counts what fits per folder and area, for the navigation", () => {
    const counts = fitCountsFor({ ingredient: motion, entities, devices, home });

    expect(counts.total).toBe(3);
    expect([counts.folder("House"), counts.folder("House/Hall"), counts.folder("Hous")]).toEqual([
      1, 1, 0,
    ]);
    expect(counts.folder(null)).toBe(2);
    expect([counts.area("cellar"), counts.area("hall"), counts.area(null)]).toEqual([1, 1, 1]);
  });
});

describe("groups in the fill list (0.17.3)", () => {
  const motion = ingredient({
    kind: "entity",
    options: { filter: { domain: "binary_sensor", device_class: "motion" } },
  });
  const entities = [
    entity("binary_sensor.hall", { deviceClass: "motion", areaId: "hall" }),
    entity("binary_sensor.fitting_group", { areaId: "hall", memberClasses: ["motion"] }),
    entity("binary_sensor.mixed_group", {
      areaId: "hall",
      memberClasses: ["motion", "occupancy"],
    }),
    entity("binary_sensor.silent_group", { areaId: "hall", memberClasses: null }),
    entity("binary_sensor.loose_group", { memberClasses: ["motion"] }),
  ];
  const devices: DeviceOption[] = [];
  const home = homeFactsOf({ entities, devices, areaIds: ["hall"] });

  it("a group whose members all fit is offered with what fits, the others only on request", () => {
    const found = candidatesFor({
      ingredient: motion,
      entities,
      devices,
      home,
      scope: { kind: "area", areaId: "hall" },
      search: "",
    });

    expect(found.here.map((row) => row.id)).toEqual([
      "binary_sensor.hall",
      "binary_sensor.fitting_group",
    ]);
    expect(found.loose.map((row) => row.id)).toEqual(["binary_sensor.loose_group"]);
    expect(found.others.map((row) => row.id)).toEqual([
      "binary_sensor.mixed_group",
      "binary_sensor.silent_group",
    ]);
    expect(found.fitCount).toBe(3);
  });

  it("… and counts in the navigation", () => {
    const counts = fitCountsFor({ ingredient: motion, entities, devices, home });

    expect(counts.total).toBe(3);
    expect([counts.area("hall"), counts.area(null)]).toEqual([2, 1]);
  });
});

describe("thingText", () => {
  const names = { "light.a": "Licht Keller", "light.b": "Licht Flur" };
  const words = {
    names,
    targetNames: { floors: {}, labels: {} },
    more: (count: number): string => `+ ${count}`,
    except: (left: string): string => `except ${left}`,
  };

  it("names one or two things, an unknown ID as it is", () => {
    expect(thingText({ value: "light.a", ...words })).toBe("Licht Keller");
    expect(thingText({ value: ["light.a", "light.x"], ...words })).toBe("Licht Keller, light.x");
  });

  it("names two and counts the rest", () => {
    expect(thingText({ value: ["light.a", "light.b", "light.c", "light.d"], ...words })).toBe(
      "Licht Keller, Licht Flur + 2",
    );
  });

  it("names every one for the hint on hovering (Fund 60)", () => {
    const value = ["light.a", "light.b", "light.c", "light.d"];

    expect(thingText({ value, isFull: true, ...words })).toBe(
      "Licht Keller, Licht Flur, light.c, light.d",
    );
    expect(thingText({ value, ...words })).toBe("Licht Keller, Licht Flur + 2");
  });

  it("names areas, devices and what a target leaves out in full too", () => {
    const value = {
      area_id: ["a1", "a2"],
      device_id: "d1",
      exclude: { entity_id: ["light.a", "light.b", "light.c"] },
    };
    const named = {
      ...words,
      names: { ...names, a1: "Küche", a2: "Flur", d1: "Gerät", "light.c": "Licht Bad" },
    };

    expect(thingText({ value, ...named })).toBe(
      "Gerät, Küche + 1, except Licht Keller, Licht Flur + 1",
    );
    expect(thingText({ value, isFull: true, ...named })).toBe(
      "Gerät, Küche, Flur, except Licht Keller, Licht Flur, Licht Bad",
    );
  });

  it("stops a very long list at the cap and counts the rest", () => {
    const ids = Array.from({ length: FULL_NAMES_MAX + 7 }, (_, index) => `light.n${index}`);
    const named = Object.fromEntries(ids.map((id, index) => [id, `L${index}`]));
    const text = thingText({ value: ids, isFull: true, ...words, names: named });

    expect(text.endsWith(`L${FULL_NAMES_MAX - 1} + 7`)).toBe(true);
    expect(text.split(", ")).toHaveLength(FULL_NAMES_MAX);
  });

  it("is empty for none", () => {
    expect(thingText({ value: [], ...words })).toBe("");
    expect(thingText({ value: undefined, ...words })).toBe("");
  });
});

describe("firstOpenKey", () => {
  const recipeOf = (...ingredients: Ingredient[]) =>
    ({ ingredients, sections: [], flow: {} }) as unknown as Recipe;

  it("names the first required ingredient that is still empty", () => {
    const first = ingredient({ kind: "entity", options: {} }, { key: "motion" });
    const second = ingredient({ kind: "entity", options: {} }, { key: "light" });
    const optional = ingredient(
      { kind: "entity", options: {} },
      { key: "extra", role: "optional" },
    );

    expect(firstOpenKey({ recipe: recipeOf(optional, first, second), values: {} })).toBe("motion");
    expect(
      firstOpenKey({ recipe: recipeOf(first, second), values: { motion: "binary_sensor.a" } }),
    ).toBe("light");
    expect(
      firstOpenKey({
        recipe: recipeOf(first, second),
        values: { motion: "binary_sensor.a", light: "light.a" },
      }),
    ).toBeNull();
  });
});
