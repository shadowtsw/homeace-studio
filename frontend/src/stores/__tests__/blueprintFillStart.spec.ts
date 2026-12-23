import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { motionLight } from "@/core/blueprints/__tests__/fixtures";
import { checkBlueprint } from "@/core/blueprints/import/gate";
import { recipeFromBlueprint, type Recipe } from "@/core/blueprints/recipe/recipe";
import { fetchEntities } from "@/services/editorService";
import { useBlueprintFillStore } from "@/stores/blueprintFillStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { EntityOption } from "@/types/editor";

vi.mock("@/services/editorService", async (original) => {
  const actual = await original<typeof import("@/services/editorService")>();

  return { ...actual, fetchEntities: vi.fn<typeof actual.fetchEntities>() };
});
vi.mock("@/services/blueprintsService", async (original) => {
  const actual = await original<typeof import("@/services/blueprintsService")>();

  return { ...actual, fetchDevices: vi.fn<typeof actual.fetchDevices>().mockResolvedValue([]) };
});

function motionRecipe(): Recipe {
  const result = checkBlueprint({ tree: motionLight() });
  if (!result.isOk) throw new Error("fixture refused");
  return recipeFromBlueprint(result.blueprint);
}

const option = (entityId: string, more: Partial<EntityOption> = {}): EntityOption =>
  ({
    entityId,
    name: entityId,
    domain: entityId.split(".")[0],
    deviceClass: null,
    integration: "demo",
    deviceId: null,
    areaId: "kitchen",
    isDisabled: false,
    ...more,
  }) as EntityOption;

/** A group of motion sensors in the kitchen, the only thing there that fits "Motion sensor". */
const group = (memberClasses: (string | null)[]): EntityOption =>
  option("binary_sensor.kitchen_group", { integration: "group", memberClasses });
const LIGHT = option("light.kitchen");

const startInKitchen = () =>
  useBlueprintFillStore().start({
    target: { domain: "automation", path: "demo/light_on_motion.yaml" },
    recipe: motionRecipe(),
    blueprintName: "Light on motion",
    categoryPath: null,
    areaId: "kitchen",
  });

describe("blueprintFillStore.start: the suggestions follow the groups of now (0.17.3)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.mocked(fetchEntities).mockReset();
  });

  it("reads the entity list again before it suggests, after a group signal nobody read", async () => {
    const lookups = useLookupsStore();
    lookups.entities = [group(["motion"]), LIGHT];
    // In HA a door contact joined the group while no blueprint was open
    lookups.missGroups();
    vi.mocked(fetchEntities).mockResolvedValue([group(["motion", "door"]), LIGHT]);

    await startInKitchen();

    const fill = useBlueprintFillStore().fill;
    expect(fetchEntities).toHaveBeenCalledTimes(1);
    // The group no longer fits: no suggestion that would be called wrong a moment later
    expect(fill?.suggested).toEqual(["light"]);
    expect(fill?.values).toEqual({ light: { entity_id: "light.kitchen" } });
    expect(fill?.marked).toBe("motion");
    // The values are open now; whoever makes up for the signal next has nothing left to read
    await lookups.catchUpGroups();
    expect(fetchEntities).toHaveBeenCalledTimes(1);
  });

  it("the other way round: a group that fits since the signal is suggested", async () => {
    const lookups = useLookupsStore();
    lookups.entities = [group(["motion", "door"]), LIGHT];
    lookups.missGroups();
    vi.mocked(fetchEntities).mockResolvedValue([group(["motion"]), LIGHT]);

    await startInKitchen();

    expect(useBlueprintFillStore().fill?.values.motion).toBe("binary_sensor.kitchen_group");
    expect(useBlueprintFillStore().fill?.suggested).toEqual(["motion", "light"]);
  });

  it("reads nothing without such a signal and suggests from the list it has", async () => {
    useLookupsStore().entities = [group(["motion"]), LIGHT];

    await startInKitchen();

    expect(fetchEntities).not.toHaveBeenCalled();
    expect(useBlueprintFillStore().fill?.suggested).toEqual(["motion", "light"]);
  });

  it("still opens when the reading fails: with the list it has", async () => {
    const lookups = useLookupsStore();
    lookups.entities = [group(["motion"]), LIGHT];
    lookups.missGroups();
    vi.mocked(fetchEntities).mockRejectedValue(new Error("HA is away"));
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await startInKitchen();

    expect(useBlueprintFillStore().fill?.suggested).toEqual(["motion", "light"]);
    quiet.mockRestore();
  });
});

describe("blueprintFillStore.isStarting: the button waits while the reading runs (0.17.3)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.mocked(fetchEntities).mockReset();
  });

  it("is on from the click until the form is open, and off again after", async () => {
    const lookups = useLookupsStore();
    lookups.entities = [group(["motion"]), LIGHT];
    lookups.missGroups();
    let arrive: (list: EntityOption[]) => void = () => undefined;
    vi.mocked(fetchEntities).mockReturnValue(new Promise((resolve) => (arrive = resolve)));
    const fill = useBlueprintFillStore();
    expect(fill.isStarting).toBe(false);

    const opening = startInKitchen();
    expect(fill.isStarting).toBe(true);
    arrive([group(["motion"]), LIGHT]);
    await opening;

    expect(fill.isStarting).toBe(false);
    expect(fill.fill).not.toBeNull();
  });

  it("is off again when the reading fails", async () => {
    const lookups = useLookupsStore();
    lookups.entities = [group(["motion"]), LIGHT];
    lookups.missGroups();
    vi.mocked(fetchEntities).mockRejectedValue(new Error("HA is away"));
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await startInKitchen();

    expect(useBlueprintFillStore().isStarting).toBe(false);
    quiet.mockRestore();
  });
});
