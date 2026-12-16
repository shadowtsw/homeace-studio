import { describe, expect, it } from "vitest";

import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import type { EntityOption } from "@/types/editor";

import {
  slotSectionOf,
  stepCandidatesFor,
  stepFitCountsFor,
  type FillScope,
} from "../fillCandidates";

const entity = (entityId: string, name: string, areaId: string | null): EntityOption =>
  ({
    entityId,
    name,
    shortName: name,
    domain: entityId.split(".")[0],
    state: "off",
    unit: null,
    deviceClass: null,
    options: null,
    areaId,
    categoryPath: null,
  }) as unknown as EntityOption;

const home = [
  entity("sensor.temp", "Temperatur", "attic"),
  entity("light.attic", "Dachlicht", "attic"),
  entity("light.hall", "Flurlicht", "hall"),
  entity("scene.cosy", "Gemütlich", "attic"),
  entity("script.night", "Nachtmodus", null),
];
const all: FillScope = { kind: "all" };

describe("the list of a place for own steps (0.17.0, Fund 21)", () => {
  it("knows the three kinds of places", () => {
    const of = (kind: string) => slotSectionOf({ selector: { kind } } as unknown as Ingredient);
    expect(of("action")).toBe("action");
    expect(of("condition")).toBe("condition");
    expect(of("trigger")).toBe("trigger");
    expect(of("entity")).toBeNull();
  });

  it("offers what becomes an action: scripts and scenes first, no sensors", () => {
    const list = stepCandidatesFor({
      section: "action",
      entities: home,
      catalog: null,
      scope: all,
      search: "",
    });
    expect(list.here.map((row) => row.id)).toEqual([
      "scene.cosy",
      "script.night",
      "light.attic",
      "light.hall",
    ]);
    expect(list.others).toEqual([]);
    expect(list.fitCount).toBe(4);
  });

  it("narrows to the area, keeps what belongs nowhere below, and searches", () => {
    const inAttic = stepCandidatesFor({
      section: "action",
      entities: home,
      catalog: null,
      scope: { kind: "area", areaId: "attic" },
      search: "",
    });
    expect(inAttic.here.map((row) => row.id)).toEqual(["scene.cosy", "light.attic"]);
    expect(inAttic.loose.map((row) => row.id)).toEqual(["script.night"]);
    expect(inAttic.fitCount).toBe(4);

    const found = stepCandidatesFor({
      section: "action",
      entities: home,
      catalog: null,
      scope: all,
      search: "flur",
    });
    expect(found.here.map((row) => row.id)).toEqual(["light.hall"]);
  });

  it("offers what can be checked in a condition place, and counts it for the navigation", () => {
    const list = stepCandidatesFor({
      section: "condition",
      entities: home,
      catalog: null,
      scope: all,
      search: "",
    });
    expect(list.here.map((row) => row.id)).toContain("sensor.temp");
    expect(list.here.map((row) => row.id)).not.toContain("scene.cosy");
    const counts = stepFitCountsFor({ section: "action", entities: home, catalog: null });
    expect(counts.total).toBe(4);
    expect(counts.area("attic")).toBe(2);
  });
});
