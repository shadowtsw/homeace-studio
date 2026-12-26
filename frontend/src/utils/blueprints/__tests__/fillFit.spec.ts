import { describe, expect, it } from "vitest";

import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import type { DeviceOption } from "@/services/blueprintsService";
import type { EntityOption } from "@/types/editor";
import type { Area } from "@/types/entry";

import { candidatesFor, scopeOf } from "../fillCandidates";
import { FIT, deviceFitOf, entityFitOf } from "../fillFit";
import { homeFactsOf } from "../fillValues";
import { thingCandidatesFor } from "../targetCandidates";
import { tileDropFor, type TileDragged } from "../tileDrop";

/**
 * Owner 25.12. (finding of 0.17.3-test1: a CPU sensor went into "Bewegungsmelder" with
 * "trotzdem"): "trotzdem" stays only for the same kind (domain) of another class; another kind
 * is refused everywhere and no longer stands under "Passt eigentlich nicht".
 */

const thing = (key: string, kind: string, options: object) =>
  ({
    key,
    name: key,
    description: "",
    selector: { kind, options },
    field: "thing",
    role: "required",
    section: null,
  }) as Ingredient;
const motion = thing("motion", "entity", {
  filter: { domain: "binary_sensor", device_class: "motion" },
});
const motionDevice = thing("motionDevice", "device", {
  entity: { domain: "binary_sensor", device_class: "motion" },
});
const motionTarget = thing("motionTarget", "target", {
  entity: { domain: "binary_sensor", device_class: "motion" },
});
const zhaLights = thing("zhaLights", "entity", {
  filter: { domain: "light", integration: "zha" },
});
const recipe = { ingredients: [motion, motionDevice, motionTarget], flow: {} } as Recipe;

const option = (
  entityId: string,
  more: Partial<EntityOption> & { deviceId?: string | null; areaId?: string | null } = {},
): EntityOption =>
  ({
    entityId,
    name: entityId,
    domain: entityId.split(".")[0],
    deviceClass: null,
    deviceId: null,
    areaId: null,
    categoryPath: null,
    ...more,
  }) as EntityOption;
const entities = [
  option("binary_sensor.hall", { deviceClass: "motion", deviceId: "hall", areaId: "hall" }),
  option("binary_sensor.presence", { deviceClass: "presence", deviceId: "desk", areaId: "office" }),
  option("binary_sensor.mixed_group", { integration: "group", memberClasses: ["motion", "door"] }),
  option("binary_sensor.silent_group", { integration: "group", memberClasses: null }),
  option("sensor.cpu", { deviceClass: "temperature", deviceId: "server", areaId: "cellar" }),
  option("light.group", { integration: "group", memberClasses: [null] }),
  option("light.mqtt", { integration: "mqtt" }),
];
const device = (deviceId: string, areaId: string): DeviceOption =>
  ({ deviceId, name: deviceId, integrations: [], areaId }) as unknown as DeviceOption;
const devices = [device("hall", "hall"), device("desk", "office"), device("server", "cellar")];
const areas: Area[] = ["hall", "office", "cellar"].map((areaId) => ({
  areaId,
  name: areaId,
  icon: null,
}));
const home = homeFactsOf({ entities, devices, areaIds: areas.map((area) => area.areaId) });
const facts = (id: string) => home.entities.find((item) => item.entityId === id);

describe("how a thing fits (0.18)", () => {
  const filter = {
    entities: [
      {
        domains: ["binary_sensor"],
        deviceClasses: ["motion"],
        integrations: [],
        supportedFeatures: [],
      },
    ],
    devices: [],
  };

  it("tells what fits, the same kind of another class, and another kind", () => {
    expect(entityFitOf(facts("binary_sensor.hall"), filter)).toBe(FIT.fits);
    expect(entityFitOf(facts("binary_sensor.presence"), filter)).toBe(FIT.near);
    // A group without a class: its members decide the class, the kind stays its own
    expect(entityFitOf(facts("binary_sensor.mixed_group"), filter)).toBe(FIT.near);
    expect(entityFitOf(facts("binary_sensor.silent_group"), filter)).toBe(FIT.near);
    expect(entityFitOf(facts("sensor.cpu"), filter)).toBe(FIT.other);
    expect(entityFitOf(facts("light.group"), filter)).toBe(FIT.other);
    expect(entityFitOf(undefined, filter)).toBeNull();
  });

  it("an integration the filter does not name is another kind, not another class", () => {
    const zha = {
      entities: [
        { domains: ["light"], deviceClasses: [], integrations: ["zha"], supportedFeatures: [] },
      ],
      devices: [],
    };
    expect(entityFitOf(facts("light.mqtt"), zha)).toBe(FIT.other);
  });

  it("a device is of the same kind when one of its entities is, of any class", () => {
    const byEntity = {
      entities: [],
      devices: [
        {
          integrations: [],
          manufacturers: [],
          models: [],
          modelIds: [],
          entities: filter.entities,
        },
      ],
    };
    const deviceFacts = (id: string) => home.devices.find((item) => item.id === id);
    expect(deviceFitOf(deviceFacts("hall"), byEntity)).toBe(FIT.fits);
    expect(deviceFitOf(deviceFacts("desk"), byEntity)).toBe(FIT.near);
    expect(deviceFitOf(deviceFacts("server"), byEntity)).toBe(FIT.other);
  });
});

describe("the list column offers no other kind (0.18)", () => {
  const all = scopeOf("__all");
  const listOf = (ingredient: Ingredient) =>
    thingCandidatesFor({ ingredient, entities, devices, home, areas, scope: all, search: "" });
  const ids = (rows: { id: string }[]) => rows.map((row) => row.id);

  it("an entity field: only another class stands under „Passt eigentlich nicht“", () => {
    const { here, others } = listOf(motion);
    expect(ids(here)).toEqual(["binary_sensor.hall"]);
    expect(ids(others)).toEqual([
      "binary_sensor.presence",
      "binary_sensor.mixed_group",
      "binary_sensor.silent_group",
    ]);
  });

  it("an integration filter: a light of another integration is not offered", () => {
    const found = candidatesFor({
      ingredient: zhaLights,
      entities,
      devices,
      home,
      scope: all,
      search: "",
    });
    expect(ids(found.others)).toEqual([]);
  });

  it("a device field and a target: devices and areas follow their entities", () => {
    expect(ids(listOf(motionDevice).others)).toEqual(["desk"]);
    const target = listOf(motionTarget);
    expect(ids(target.here)).toEqual(["hall", "hall", "binary_sensor.hall"]);
    expect(ids(target.others)).toEqual([
      "office",
      "desk",
      "binary_sensor.presence",
      "binary_sensor.mixed_group",
      "binary_sensor.silent_group",
    ]);
  });
});

describe("dropping onto the marked tile (0.18)", () => {
  const marked = (ingredient: Ingredient, dragged: TileDragged) =>
    tileDropFor({ ingredient, recipe, value: undefined, home, dragged, isMarked: true });

  it("takes another class „trotzdem“, refuses another kind", () => {
    const entity = (id: string): TileDragged => ({ kind: "entity", id });
    expect(marked(motion, entity("binary_sensor.presence"))).toMatchObject({ isMisfit: true });
    expect(marked(motion, entity("binary_sensor.mixed_group"))).toMatchObject({ isMisfit: true });
    expect(marked(motion, entity("sensor.cpu"))).toEqual({ refusal: "otherKind" });
    expect(marked(motion, entity("light.group"))).toEqual({ refusal: "otherKind" });
  });

  it("the same for a device field and the areas and devices of a target", () => {
    expect(marked(motionDevice, { kind: "device", id: "desk" })).toMatchObject({ isMisfit: true });
    expect(marked(motionDevice, { kind: "device", id: "server" })).toEqual({
      refusal: "otherKind",
    });
    expect(marked(motionTarget, { kind: "area", id: "office" })).toMatchObject({ isMisfit: true });
    expect(marked(motionTarget, { kind: "area", id: "cellar" })).toEqual({ refusal: "otherKind" });
    expect(marked(motionTarget, { kind: "device", id: "server" })).toEqual({
      refusal: "otherKind",
    });
  });
});
