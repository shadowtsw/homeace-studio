import { describe, expect, it } from "vitest";

import type { HomeFacts } from "@/core/blueprints/form/formModel";
import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";

import { thingIds, thingText, withoutThing, withThing } from "../fillValues";
import { soleEntityId, withEntityId } from "../targetValue";
import { tileDropFor } from "../tileDrop";

/**
 * The tile of a target (0.17.1, review finding 1): an area, device, label or floor picked in HA was
 * written back as an entity or went missing when a lamp was added or taken away.
 */
const target = {
  key: "lights",
  name: "Lights",
  description: "",
  selector: { kind: "target", options: {} },
  field: "thing",
  role: "required",
  section: null,
} as Ingredient;
const recipe = { ingredients: [target], flow: {} } as unknown as Recipe;

const lamp = (entityId: string) => ({
  entityId,
  deviceClass: null,
  integration: null,
  deviceId: null,
});
const home: HomeFacts = {
  entities: [lamp("light.a"), lamp("light.b")],
  devices: [],
  areaIds: ["kitchen"],
};

/** What else a target can name; each as HA's picker (a list) and as YAML by hand (a text) has it. */
const OTHERS = [
  ["area_id", ["kitchen"]],
  ["area_id", "kitchen"],
  ["device_id", ["d1", "d2"]],
  ["device_id", "d1"],
  ["label_id", ["deko"]],
  ["label_id", "deko"],
  ["floor_id", ["ground"]],
  ["floor_id", "ground"],
] as const;

const click = (value: unknown, id = "light.a") => withThing({ ingredient: target, value, id });
const takeAway = (value: unknown, id = "light.a") =>
  withoutThing({ ingredient: target, value, id });
const drop = (value: unknown, id = "light.a") =>
  tileDropFor({ ingredient: target, recipe, value, home, dragged: { kind: "entity", id } });

describe.each(OTHERS)("a target with %s %j", (key, ids) => {
  it("keeps it when an entity joins, by click and by dragging", () => {
    const joined = { [key]: ids, entity_id: ["light.a"] };

    expect(click({ [key]: ids })).toEqual(joined);
    expect(drop({ [key]: ids })).toEqual({ kind: "add", value: joined });
  });

  it("keeps it when the entity beside it goes", () => {
    expect(takeAway({ [key]: ids, entity_id: ["light.a"] })).toEqual({ [key]: ids });
    expect(takeAway({ [key]: ids, entity_id: "light.a" })).toEqual({ [key]: ids });
    expect(takeAway({ [key]: ids, entity_id: ["light.a", "light.b"] })).toEqual({
      [key]: ids,
      entity_id: ["light.b"],
    });
  });

  it("ticks only its entities in the list", () => {
    expect(thingIds({ [key]: ids, entity_id: "light.a" })).toEqual(["light.a"]);
  });
});

describe("a target of several kinds", () => {
  const full = {
    entity_id: ["light.b"],
    device_id: ["d1"],
    area_id: ["kitchen"],
    floor_id: ["ground"],
    label_id: ["kitchen"],
    exclude: { label_id: ["night"] },
  };

  it("keeps everything, also what HomeAce does not know and the same ID at two keys", () => {
    expect(click(full)).toEqual({ ...full, entity_id: ["light.b", "light.a"] });
    const { entity_id: _gone, ...rest } = full;
    expect(takeAway(full, "light.b")).toEqual(rest);
    expect(takeAway(full, "kitchen")).toEqual(full);
  });

  it("leaves out empty keys and is gone once it names nothing", () => {
    expect(click({ area_id: [], device_id: null, entity_id: "" })).toEqual({
      entity_id: ["light.a"],
    });
    expect(takeAway({ entity_id: ["light.a"], area_id: [] })).toBeUndefined();
    expect(takeAway({ entity_id: ["light.a"], exclude: { label_id: "night" } })).toBeUndefined();
  });

  it("is empty only when it names nothing at all", () => {
    expect(drop(undefined)).toEqual({ kind: "insert", value: { entity_id: ["light.a"] } });
    expect(drop({ area_id: [] })).toEqual({ kind: "insert", value: { entity_id: ["light.a"] } });
    expect(drop({ label_id: "deko", entity_id: ["light.a"] })).toEqual({ refusal: "taken" });
  });
});

describe("the words for a target", () => {
  const names = { "light.a": "Lamp", d1: "Dimmer", kitchen: "Kitchen" };
  const targetNames = { floors: { ground: "Ground floor" }, labels: { kitchen: "Cooking" } };
  const text = (value: unknown) =>
    thingText({
      value,
      names,
      targetNames,
      more: (count) => `+ ${count}`,
      except: (list) => `except ${list}`,
    });

  it("names each kind, the same ID by its key", () => {
    expect(text({ device_id: "d1", area_id: "kitchen" })).toBe("Dimmer, Kitchen");
    expect(text({ label_id: ["kitchen"], floor_id: ["ground"] })).toBe("Ground floor, Cooking");
    expect(text({ area_id: ["kitchen"], label_id: ["kitchen"] })).toBe("Kitchen, Cooking");
  });

  it("counts the rest and shows an ID without a name as it is", () => {
    expect(text({ entity_id: "light.a", area_id: "kitchen", label_id: ["x", "y"] })).toBe(
      "Lamp, Kitchen + 2",
    );
    expect(text({ label_id: "gone" })).toBe("gone");
  });

  it("says what it leaves out", () => {
    expect(text({ area_id: "kitchen", exclude: { entity_id: ["light.a"] } })).toBe(
      "Kitchen, except Lamp",
    );
    expect(text({ entity_id: [] })).toBe("");
  });
});

/**
 * Fund 102 (0.17.3, counter-review Session 137): HA reads `entity_id: all` (and `none`) only alone
 * (`cv.comp_entity_ids`); a lamp taken from the fill list or dropped on the tile made
 * `["all", "light.a"]`, which HA refuses when saving. The same rule as the picker (Fund 64).
 */
describe("`all` and `none` stand alone in a target (Fund 102)", () => {
  const several = {
    ...target,
    key: "lamps",
    selector: { kind: "entity", options: { multiple: true } },
  } as Ingredient;

  it.each(["all", ["all"], "none", "ALL"])(
    "a lamp takes the place of %j, by click and by dragging, and the sign says „ersetzen“",
    (word) => {
      expect(click({ entity_id: word })).toEqual({ entity_id: ["light.a"] });
      expect(drop({ entity_id: word })).toEqual({
        kind: "replace",
        value: { entity_id: ["light.a"] },
      });
    },
  );

  it("adds as before when the target names no such word", () => {
    expect(drop({ entity_id: "light.b" })).toEqual({
      kind: "add",
      value: { entity_id: ["light.b", "light.a"] },
    });
  });

  it("a word put in replaces the entities", () => {
    expect(withEntityId(["light.a", "light.b"], "all")).toEqual(["all"]);
    expect(withEntityId(["all"], "all")).toEqual(["all"]);
  });

  it("keeps what else the target names", () => {
    expect(click({ entity_id: "all", area_id: "kitchen" })).toEqual({
      entity_id: ["light.a"],
      area_id: "kitchen",
    });
  });

  it("an area or a device joins beside it, under its own key", () => {
    expect(
      withThing({ ingredient: target, value: { entity_id: "all" }, id: "kitchen", kind: "area" }),
    ).toEqual({
      entity_id: "all",
      area_id: ["kitchen"],
    });
  });

  it("also in a field of several entities", () => {
    expect(withThing({ ingredient: several, value: "all", id: "light.a" })).toEqual(["light.a"]);
    expect(withThing({ ingredient: several, value: ["none"], id: "light.a" })).toEqual(["light.a"]);
  });
});

describe("soleEntityId", () => {
  it("names the entity a value holds alone, as a string, a list of one or a target", () => {
    expect(soleEntityId("light.a")).toBe("light.a");
    expect(soleEntityId(["light.a"])).toBe("light.a");
    expect(soleEntityId({ entity_id: ["light.a"], area_id: [] })).toBe("light.a");
  });

  it("is null when the value names anything else beside it, or nothing", () => {
    expect(soleEntityId(["light.a", "light.b"])).toBeNull();
    expect(soleEntityId({ entity_id: "light.a", device_id: "d1" })).toBeNull();
    expect(soleEntityId({ entity_id: "light.a", label_id: "x" })).toBeNull();
    expect(soleEntityId({ entity_id: "light.a", exclude: { entity_id: "light.b" } })).toBeNull();
    expect(soleEntityId({ area_id: "kitchen" })).toBeNull();
    expect(soleEntityId(undefined)).toBeNull();
    expect(soleEntityId("")).toBeNull();
  });
});
