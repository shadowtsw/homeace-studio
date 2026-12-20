import { describe, expect, it } from "vitest";

import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import type { DeviceOption } from "@/services/blueprintsService";
import type { EntityOption } from "@/types/editor";

import { candidatesFor, scopeOf } from "../fillCandidates";
import { homeFactsOf } from "../fillValues";

const ingredient = {
  key: "d",
  name: "D",
  description: "",
  selector: { kind: "device", options: {} },
  field: "thing",
  role: "required",
  section: null,
} as Ingredient;

const entity = (entityId: string, deviceId: string, categoryPath: string | null): EntityOption =>
  ({
    entityId,
    name: entityId,
    deviceClass: null,
    deviceId,
    areaId: null,
    categoryPath,
  }) as EntityOption;

const device = (deviceId: string): DeviceOption =>
  ({
    deviceId,
    name: deviceId,
    manufacturer: null,
    model: null,
    modelId: null,
    integrations: [],
    areaId: null,
    areaName: null,
  }) as DeviceOption;

describe("devices in the fill list (0.17.1)", () => {
  const entities = [
    entity("sensor.a1", "plain", null),
    entity("sensor.b1", "foldered", "House"),
    entity("sensor.c1", "deep", "House/A"),
    entity("sensor.c2", "deep", "House/A/B"),
  ];
  const devices = [device("plain"), device("foldered"), device("deep")];
  const home = homeFactsOf({ entities, devices, areaIds: [] });
  const run = (category: string) =>
    candidatesFor({ ingredient, entities, devices, home, scope: scopeOf(category), search: "" });

  it("a device without area whose entities lie in a folder is not 'without a room'", () => {
    const found = run("House/A");

    expect(found.loose.map((row) => row.id)).toEqual(["plain"]);
  });

  it("stands once, in its innermost folder", () => {
    const found = run("__all");
    const deep = found.here.filter((row) => row.id === "deep");

    expect(deep).toHaveLength(1);
    expect(deep[0]?.folder).toBe("House/A/B");
  });

  it("with a folder chosen the innermost folder inside it counts", () => {
    expect(run("House/A").here.find((row) => row.id === "deep")?.folder).toBe("House/A/B");
    expect(run("House").here.map((row) => row.id)).toEqual(["foldered", "deep"]);
  });
});

describe("devices with part of their entities in a folder (0.17.1, Nachprüfung D4 and D5)", () => {
  const entities = [
    entity("sensor.p1", "part", "Zeta/Deep/X"),
    entity("sensor.p2", "part", null),
    entity("sensor.m1", "many", "House/Terrace"),
    entity("sensor.m2", "many", "Zeta/Deep/X"),
  ];
  const devices = [device("part"), device("many")];
  const home = homeFactsOf({ entities, devices, areaIds: [] });
  const run = (category: string) =>
    candidatesFor({ ingredient, entities, devices, home, scope: scopeOf(category), search: "" });

  it('under "Ohne Ordner" no folder is named', () => {
    const rows = run("__uncategorized").here.filter((row) => row.id === "part");

    expect(rows.map((row) => row.folder)).toEqual([null]);
  });

  it("keeps all folders of a device, for the order to pick the nearest to the own place", () => {
    const many = run("__all").here.find((row) => row.id === "many");

    expect(many?.folder).toBe("Zeta/Deep/X");
    expect([...(many?.folders ?? [])].sort()).toEqual(["House/Terrace", "Zeta/Deep/X"]);
  });
});
