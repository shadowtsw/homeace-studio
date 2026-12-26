import { describe, expect, it } from "vitest";

import type { HomeFacts } from "@/core/blueprints/form/formModel";
import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";

import { tileDropFor, type TileDragged } from "../tileDrop";

const ingredient = (key: string, selector: Ingredient["selector"], field = "thing") =>
  ({
    key,
    name: key,
    description: "",
    selector,
    field,
    role: "required",
    section: null,
  }) as Ingredient;

const motion = ingredient("motion", {
  kind: "entity",
  options: { filter: { domain: "binary_sensor", device_class: "motion" } },
});
const lights = ingredient("lights", { kind: "entity", options: { multiple: true } });
const phone = ingredient("phone", {
  kind: "device",
  options: { filter: { integration: "mobile_app" } },
});
const bright = ingredient("bright", { kind: "number", options: {} }, "number");
const note = ingredient("note", { kind: "text", options: {} }, "text");

const recipe = {
  ingredients: [motion, lights, phone, bright, note],
  flow: {
    actions: [{ action: "light.turn_on", data: { brightness_pct: { "!input": "bright" } } }],
  },
} as unknown as Recipe;

const sensor = (entityId: string, deviceClass: string | null) => ({
  entityId,
  deviceClass,
  integration: null,
  deviceId: null,
});
const home: HomeFacts = {
  entities: [
    sensor("binary_sensor.hall", "motion"),
    sensor("binary_sensor.door", "door"),
    sensor("sensor.cpu", "temperature"),
    sensor("light.a", null),
    sensor("light.b", null),
    sensor("input_number.level", null),
  ],
  devices: [
    {
      id: "pixel",
      manufacturer: "Google",
      model: "Pixel 8",
      modelId: null,
      integrations: ["mobile_app"],
      entities: [],
    },
    {
      id: "plug",
      manufacturer: "Shelly",
      model: "Plug",
      modelId: null,
      integrations: ["shelly"],
      entities: [],
    },
  ],
  areaIds: [],
};

const entity = (id: string): TileDragged => ({ kind: "entity", id });
const device = (id: string): TileDragged => ({ kind: "device", id });
const drop = (item: Ingredient, dragged: TileDragged, value?: unknown) =>
  tileDropFor({ ingredient: item, recipe, value, home, dragged });

describe("tileDropFor", () => {
  it("puts a fitting entity in, replaces a single value and adds to a list", () => {
    expect(drop(motion, entity("binary_sensor.hall"))).toEqual({
      kind: "insert",
      value: "binary_sensor.hall",
    });
    expect(drop(motion, entity("binary_sensor.hall"), "binary_sensor.old")).toEqual({
      kind: "replace",
      value: "binary_sensor.hall",
    });
    expect(drop(lights, entity("light.b"), ["light.a"])).toEqual({
      kind: "add",
      value: ["light.a", "light.b"],
    });
  });

  it("says why not: already in, does not fit the filter, takes nothing from the list", () => {
    expect(drop(motion, entity("binary_sensor.hall"), "binary_sensor.hall")).toEqual({
      refusal: "taken",
    });
    expect(drop(motion, entity("binary_sensor.door"))).toEqual({ refusal: "misfit" });
    expect(drop(motion, entity("binary_sensor.unknown"))).toEqual({ refusal: "misfit" });
    expect(drop(note, entity("light.a"))).toEqual({ refusal: "noThing" });
  });

  it("lets the marked tile take the same kind of another class, like a click does (Fund 44)", () => {
    const marked = (item: Ingredient, dragged: TileDragged, value?: unknown) =>
      tileDropFor({ ingredient: item, recipe, value, home, dragged, isMarked: true });
    expect(marked(motion, entity("binary_sensor.door"))).toEqual({
      kind: "insert",
      value: "binary_sensor.door",
      isMisfit: true,
    });
    expect(marked(motion, entity("binary_sensor.door"), "binary_sensor.old")).toMatchObject({
      kind: "replace",
      isMisfit: true,
    });
    // What fits is not called a misfit; every other tile refuses as before
    expect(marked(motion, entity("binary_sensor.hall"))).toEqual({
      kind: "insert",
      value: "binary_sensor.hall",
    });
    expect(drop(motion, entity("binary_sensor.door"))).toEqual({ refusal: "misfit" });
    // Unchanged for the marked tile: a device, already in, nothing from nowhere
    expect(marked(motion, device("pixel"))).toEqual({ refusal: "misfit" });
    expect(marked(phone, entity("light.a"))).toEqual({ refusal: "misfit" });
    expect(marked(motion, entity("binary_sensor.door"), "binary_sensor.door")).toEqual({
      refusal: "taken",
    });
    expect(marked(motion, entity("binary_sensor.unknown"))).toEqual({ refusal: "misfit" });
  });

  it("refuses another kind on every tile, the marked one too (owner 25.12.)", () => {
    const marked = (item: Ingredient, dragged: TileDragged) =>
      tileDropFor({ ingredient: item, recipe, value: undefined, home, dragged, isMarked: true });
    // The finding of 0.17.3-test1: a CPU sensor went into "Bewegungsmelder" with "trotzdem"
    expect(marked(motion, entity("sensor.cpu"))).toEqual({ refusal: "otherKind" });
    expect(marked(motion, entity("light.a"))).toEqual({ refusal: "otherKind" });
    expect(drop(motion, entity("sensor.cpu"))).toEqual({ refusal: "otherKind" });
    // Another integration or maker is not another domain: a plug goes in "trotzdem" (owner 26.12.)
    expect(marked(phone, device("plug"))).toMatchObject({ kind: "insert", isMisfit: true });
  });

  it("takes a device only on a device tile, and an entity never there", () => {
    expect(drop(phone, device("pixel"))).toEqual({ kind: "insert", value: "pixel" });
    expect(drop(phone, device("plug"))).toEqual({ refusal: "misfit" });
    expect(drop(phone, entity("light.a"))).toEqual({ refusal: "misfit" });
    // A device ID never becomes the value of an entity field or of a value tile
    expect(drop(motion, device("pixel"))).toEqual({ refusal: "misfit" });
    expect(drop(lights, device("pixel"))).toEqual({ refusal: "misfit" });
    expect(drop(bright, device("pixel"))).toEqual({ refusal: "misfit" });
  });

  describe("a group counts as what its members are (0.17.3)", () => {
    const group = (entityId: string, memberClasses: (string | null)[] | null) => ({
      ...sensor(entityId, null),
      integration: "group",
      memberClasses,
    });
    const withGroups: HomeFacts = {
      ...home,
      entities: [
        ...home.entities,
        group("binary_sensor.fitting_group", ["motion"]),
        group("binary_sensor.mixed_group", ["motion", "occupancy"]),
        group("binary_sensor.silent_group", null),
      ],
    };
    const dropOf = (id: string, isMarked: boolean) =>
      tileDropFor({
        ingredient: motion,
        recipe,
        value: undefined,
        home: withGroups,
        dragged: entity(id),
        isMarked,
      });

    it("a tile that is not marked takes a group whose members all fit, without „trotzdem“", () => {
      expect(dropOf("binary_sensor.fitting_group", false)).toEqual({
        kind: "insert",
        value: "binary_sensor.fitting_group",
      });
      expect(dropOf("binary_sensor.fitting_group", true)).toEqual({
        kind: "insert",
        value: "binary_sensor.fitting_group",
      });
    });

    it("a mixed group is refused there, and only the marked tile takes it anyway", () => {
      expect(dropOf("binary_sensor.mixed_group", false)).toEqual({ refusal: "misfit" });
      expect(dropOf("binary_sensor.mixed_group", true)).toEqual({
        kind: "insert",
        value: "binary_sensor.mixed_group",
        isMisfit: true,
      });
    });

    it("a group HA shows no members of is not offered: refused, the marked tile takes it anyway", () => {
      expect(dropOf("binary_sensor.silent_group", false)).toEqual({ refusal: "misfit" });
      expect(dropOf("binary_sensor.silent_group", true)).toMatchObject({ isMisfit: true });
    });
  });

  it("puts a helper into a value tile the way a click in the list does", () => {
    const helper = drop(bright, entity("input_number.level"));
    expect(helper).toMatchObject({ kind: "insert" });
    expect(String((helper as { value: unknown }).value)).toContain("input_number.level");
    expect(drop(bright, entity("light.a"))).toEqual({ refusal: "misfit" });
  });
});
