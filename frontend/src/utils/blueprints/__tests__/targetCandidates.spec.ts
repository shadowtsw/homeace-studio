import { describe, expect, it } from "vitest";

import type { HomeFacts } from "@/core/blueprints/form/formModel";
import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import type { DeviceOption } from "@/services/blueprintsService";
import type { EntityOption } from "@/types/editor";
import type { Area } from "@/types/entry";

import { thingCandidatesFor, thingFitCountsFor } from "../targetCandidates";
import { tileDropFor } from "../tileDrop";

/**
 * Fund 59 (0.17.3): a target offers its areas and devices as rows of the fill list, and they go
 * onto its tile by dragging like an entity. What fits follows HA's picker: a device with an entity
 * that fits, an area with something that fits.
 */

const thing = (key: string, kind: string, options: object = {}) =>
  ({
    key,
    name: key,
    description: "",
    selector: { kind, options },
    field: "thing",
    role: "required",
    section: null,
  }) as Ingredient;
const lights = thing("lights", "target", { entity: [{ domain: "light" }] });
const anything = thing("anything", "target");
const lamp = thing("lamp", "entity", { filter: [{ domain: "light" }] });
const recipe = { ingredients: [lights, anything, lamp], flow: {} } as unknown as Recipe;

const facts = (entityId: string, areaId: string | null, deviceId: string | null = null) => ({
  entityId,
  deviceClass: null,
  integration: null,
  deviceId,
  areaId,
});
const home: HomeFacts = {
  entities: [
    facts("light.kitchen", "kitchen", "ceiling"),
    facts("light.attic", "attic"),
    facts("sensor.cellar", "cellar", "meter"),
  ],
  devices: [
    {
      id: "ceiling",
      manufacturer: null,
      model: null,
      modelId: null,
      integrations: [],
      entities: [facts("light.kitchen", "kitchen", "ceiling")],
      areaId: "kitchen",
    },
    {
      id: "meter",
      manufacturer: null,
      model: null,
      modelId: null,
      integrations: [],
      entities: [facts("sensor.cellar", "cellar", "meter")],
      areaId: "cellar",
    },
  ],
  areaIds: ["kitchen", "attic", "cellar"],
};

const drop = (
  ingredient: Ingredient,
  value: unknown,
  dragged: { kind: "entity" | "device" | "area"; id: string },
  isMarked = false,
) => tileDropFor({ ingredient, recipe, value, home, dragged, isMarked });

describe("dropping an area or a device onto the tile of a target (Fund 59)", () => {
  it("puts it in under its own key, next to what is there", () => {
    expect(drop(lights, { entity_id: ["light.kitchen"] }, { kind: "area", id: "attic" })).toEqual({
      kind: "add",
      value: { entity_id: ["light.kitchen"], area_id: ["attic"] },
    });
    expect(drop(lights, undefined, { kind: "device", id: "ceiling" })).toEqual({
      kind: "insert",
      value: { device_id: ["ceiling"] },
    });
  });

  it("says it is in already, by its own key only", () => {
    expect(drop(lights, { area_id: "attic" }, { kind: "area", id: "attic" })).toEqual({
      refusal: "taken",
    });
    // A label with the ID of the area is no area
    expect(drop(lights, { label_id: ["attic"] }, { kind: "area", id: "attic" })).toMatchObject({
      kind: "add",
    });
  });

  it("refuses what does not fit; another kind on the marked tile too (0.18)", () => {
    expect(drop(lights, undefined, { kind: "area", id: "cellar" })).toEqual({
      refusal: "otherKind",
    });
    expect(drop(lights, undefined, { kind: "device", id: "meter" })).toEqual({
      refusal: "otherKind",
    });
    // The cellar has only a sensor, no light of any class: no "trotzdem" (owner 25.12.)
    expect(drop(lights, undefined, { kind: "area", id: "cellar" }, true)).toEqual({
      refusal: "otherKind",
    });
    expect(drop(lights, undefined, { kind: "device", id: "meter" }, true)).toEqual({
      refusal: "otherKind",
    });
    expect(drop(anything, undefined, { kind: "area", id: "cellar" })).toMatchObject({
      kind: "insert",
    });
  });

  it("never takes an area the home does not know, nor an area on an entity field", () => {
    expect(drop(lights, undefined, { kind: "area", id: "gone" }, true)).toEqual({
      refusal: "misfit",
    });
    expect(drop(lamp, undefined, { kind: "area", id: "kitchen" }, true)).toEqual({
      refusal: "misfit",
    });
  });
});

const option = (entityId: string, areaId: string | null, deviceId: string | null = null) =>
  ({
    entityId,
    name: entityId,
    domain: entityId.split(".")[0],
    areaId,
    deviceId,
    categoryPath: areaId === "attic" ? "Haus" : null,
  }) as EntityOption;
const entities = [
  option("light.kitchen", "kitchen", "ceiling"),
  option("light.attic", "attic"),
  option("sensor.cellar", "cellar", "meter"),
];
const device = (deviceId: string, areaId: string): DeviceOption => ({
  deviceId,
  name: deviceId,
  manufacturer: null,
  model: null,
  modelId: null,
  integrations: [],
  areaId,
  areaName: null,
});
const devices = [device("ceiling", "kitchen"), device("meter", "cellar")];
const areas: Area[] = [
  { areaId: "kitchen", name: "Küche", icon: null },
  { areaId: "attic", name: "Dachboden", icon: null },
  { areaId: "cellar", name: "Keller", icon: null },
];

describe("the rows and counts of a target (Fund 59)", () => {
  const all = { kind: "all" } as const;
  const rowsOf = (scope: Parameters<typeof thingCandidatesFor>[0]["scope"], search = "") =>
    thingCandidatesFor({ ingredient: lights, entities, devices, home, areas, scope, search });

  it("lists areas first, then devices, then entities; another kind not even on request", () => {
    const { here, others, fitCount } = rowsOf(all);

    expect(here.map((row) => row.id)).toEqual([
      "kitchen",
      "attic",
      "ceiling",
      "light.kitchen",
      "light.attic",
    ]);
    expect(here[0]).toMatchObject({ isArea: true, areaId: "kitchen", folder: null });
    // The cellar, its meter and its sensor hold no light (0.18: not under "Passt eigentlich nicht")
    expect(others).toEqual([]);
    expect(fitCount).toBe(5);
  });

  it("narrows by area and by search; an area lies in no folder", () => {
    expect(rowsOf({ kind: "area", areaId: "kitchen" }).here.map((row) => row.id)).toEqual([
      "kitchen",
      "ceiling",
      "light.kitchen",
    ]);
    expect(rowsOf(all, "dach").here.map((row) => row.id)).toEqual(["attic"]);
    expect(rowsOf({ kind: "folder", path: "Haus" }).here.map((row) => row.id)).toEqual([
      "light.attic",
    ]);
  });

  it("counts the same rows in the navigation", () => {
    const counts = thingFitCountsFor({ ingredient: lights, entities, devices, home });

    expect(counts.total).toBe(5);
    expect(counts.area("kitchen")).toBe(3);
    expect(counts.area("cellar")).toBe(0);
    // Areas, the device and the kitchen lamp lie in no folder
    expect(counts.folder(null)).toBe(4);
    expect(counts.folder("Haus")).toBe(1);
  });

  it("leaves every other thing as it was", () => {
    const options = { ingredient: lamp, entities, devices, home, areas, scope: all, search: "" };

    expect(thingCandidatesFor(options).here.map((row) => row.id)).toEqual([
      "light.kitchen",
      "light.attic",
    ]);
    expect(thingFitCountsFor({ ingredient: lamp, entities, devices, home }).total).toBe(2);
  });
});
