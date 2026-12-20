import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { checkAdopt } from "@/core/blueprints/recipe/adopt";
import { fetchFlow } from "@/services/editorService";
import { useOwnBlueprintStore } from "@/stores/ownBlueprintStore";
import { ownChanges } from "@/utils/blueprints/ownChanges";
import { plainCopy } from "@/utils/plainCopy";
import type { Flow } from "@/types/editor";

vi.mock("@/services/editorService", () => ({ fetchFlow: vi.fn<() => Promise<Flow>>() }));
vi.mock("@/services/blueprintsService", async (original) => {
  const actual = await original<typeof import("@/services/blueprintsService")>();

  return {
    ...actual,
    fetchDevices: vi.fn<() => Promise<unknown>>(() => Promise.resolve([])),
  };
});
vi.mock("@/stores/blueprintsStore", () => ({
  useBlueprintsStore: () => ({ load: () => Promise.resolve(), read: () => Promise.resolve() }),
}));

/** Motion turns a light on, then a script runs, then the light goes off. */
const terrace = (): Flow => ({
  entityId: "automation.terrace",
  kind: "automation",
  isEditable: true,
  entityNames: { "binary_sensor.terrace_motion": "Terrace motion", "light.terrace": "Terrace" },
  config: {
    id: "1",
    alias: "Terrace light",
    triggers: [{ trigger: "state", entity_id: "binary_sensor.terrace_motion", to: "on" }],
    actions: [
      { action: "light.turn_on", target: { entity_id: "light.terrace" } },
      { action: "script.terrace_music" },
      { action: "light.turn_off", target: { entity_id: "light.terrace" } },
    ],
  },
});

async function started() {
  const own = useOwnBlueprintStore();
  vi.mocked(fetchFlow).mockResolvedValueOnce(terrace());
  await own.startFromEntry("automation.terrace");
  if (!own.fresh) throw new Error("no draft");
  return { own, draft: own.fresh };
}

describe("places for own steps in a draft (0.17-Fund 15)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
  });

  it("B: the place is empty; switching over gives it the automation's steps, so it runs as before", async () => {
    const { own, draft } = await started();
    const made = own.makeSlotAt(draft, {
      listPath: ["actions"],
      from: 2,
      count: 1,
      name: "Danach",
      keepSteps: false,
    });
    expect(made).toEqual({ key: "danach", dropped: [] });
    expect((draft.recipe.flow.actions as unknown[])[2]).toEqual({
      sequence: { "!input": "danach" },
    });
    const values = own.adoptValues(draft);
    // The step's lamp is the automation's own one again, not the ingredient
    expect(values.danach).toEqual([
      { action: "light.turn_off", target: { entity_id: "light.terrace" } },
    ]);
    expect(
      checkAdopt({ recipe: plainCopy(draft.recipe), values, config: terrace().config }).isSame,
    ).toBe(true);
    expect(ownChanges(draft)).toContainEqual({ kind: "added", name: "Danach" });
    expect(ownChanges(draft)).toContainEqual({ kind: "step", op: "slot" });
  });

  it("C: the steps stay as the default", async () => {
    const { own, draft } = await started();
    own.makeSlotAt(draft, {
      listPath: ["actions"],
      from: 1,
      count: 1,
      name: "Musik",
      keepSteps: true,
    });
    expect(draft.recipe.ingredients.at(-1)?.default).toEqual([{ action: "script.terrace_music" }]);
  });

  it("C is refused for steps that use an ingredient, and nothing changes", async () => {
    const { own, draft } = await started();
    const before = JSON.stringify(draft.recipe);
    const made = own.makeSlotAt(draft, {
      listPath: ["actions"],
      from: 2,
      count: 1,
      name: "Danach",
      keepSteps: true,
    });
    expect(made).toBeNull();
    expect(JSON.stringify(draft.recipe)).toBe(before);
  });

  it("back to fixed steps: an empty place leaves nothing, its value for switching over goes", async () => {
    const { own, draft } = await started();
    own.makeSlotAt(draft, {
      listPath: ["actions"],
      from: 2,
      count: 1,
      name: "Danach",
      keepSteps: false,
    });
    const back = own.unmakeSlotAt(draft, { listPath: ["actions"], index: 2 });
    expect(back).toEqual({ key: "danach", steps: [] });
    expect(draft.recipe.flow.actions).toHaveLength(2);
    expect(draft.recipe.ingredients.some((item) => item.key === "danach")).toBe(false);
    expect(own.fresh?.thingValues).not.toHaveProperty("danach");
    expect(ownChanges(draft)).toContainEqual({ kind: "step", op: "unslot" });
  });

  it("drops an ingredient only the steps used, and says so", async () => {
    const { own, draft } = await started();
    // Both lamp steps into places: the lamp is in no step any more
    own.makeSlotAt(draft, {
      listPath: ["actions"],
      from: 2,
      count: 1,
      name: "Aus",
      keepSteps: false,
    });
    const made = own.makeSlotAt(draft, {
      listPath: ["actions"],
      from: 0,
      count: 1,
      name: "An",
      keepSteps: false,
    });
    expect(made?.dropped.map((item) => item.name)).toEqual(["Terrace"]);
    // The automation's values still hold the lamp in both places
    const values = own.adoptValues(draft);
    expect(
      checkAdopt({ recipe: plainCopy(draft.recipe), values, config: terrace().config }).isSame,
    ).toBe(true);
    // No value for the lamp that left: the backend refuses a value it has no ingredient for (lab 14.12.)
    expect(values).not.toHaveProperty(made?.dropped[0]?.key ?? "?");
    const keys = draft.recipe.ingredients.map((item) => item.key);
    expect(Object.keys(values).filter((key) => !keys.includes(key))).toEqual([]);
  });
});
