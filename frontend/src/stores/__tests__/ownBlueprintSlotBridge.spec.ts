import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { checkAdopt } from "@/core/blueprints/recipe/adopt";
import { fetchFlow } from "@/services/editorService";
import { plainCopy } from "@/utils/plainCopy";
import { useOwnBlueprintStore } from "@/stores/ownBlueprintStore";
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

/** A message reads the temperature in a formula, then the hall lamp goes on. */
const message = (): Flow => ({
  entityId: "automation.message",
  kind: "automation",
  isEditable: true,
  entityNames: { "sensor.temp": "Temperatur", "light.flur": "Flur" },
  config: {
    id: "1",
    alias: "Message",
    triggers: [{ trigger: "event", event_type: "button" }],
    actions: [
      { action: "notify.notify", data: { message: "{{ states('sensor.temp') }} Grad" } },
      { action: "light.turn_on", target: { entity_id: "light.flur" } },
    ],
  },
});

describe("a place left empty keeps what its steps read (review 16.12., finding 12)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
  });

  it("the steps the automation keeps in the place get the variable of an ingredient that left", async () => {
    const own = useOwnBlueprintStore();
    vi.mocked(fetchFlow).mockResolvedValueOnce(message());
    await own.startFromEntry("automation.message");
    const draft = own.fresh;
    if (!draft) throw new Error("no draft");
    const temp = draft.recipe.ingredients.find((item) => item.name === "Temperatur");
    expect(temp?.bridges?.[0]?.variable).toBe(temp?.key);

    const made = own.makeSlotAt(draft, {
      listPath: ["actions"],
      from: 0,
      count: 1,
      name: "Meldung",
      keepSteps: false,
    });

    expect(made?.dropped.map((item) => item.key)).toEqual([temp?.key]);
    const steps = own.fresh?.thingValues[made?.key ?? ""];
    // The formula still reads the variable; a step in front gives it the entity it had
    expect(steps).toEqual([
      { variables: { [temp?.key ?? ""]: "sensor.temp" } },
      { action: "notify.notify", data: { message: `{{ states(${temp?.key}) }} Grad` } },
    ]);
    const adopt = checkAdopt({
      recipe: plainCopy(draft.recipe),
      values: own.adoptValues(draft),
      config: plainCopy(draft.originFlow),
    });
    expect(adopt).toMatchObject({ isSame: false, missing: [] });
  });

  it("steps without a formula of a leaving ingredient stay as they were", async () => {
    const own = useOwnBlueprintStore();
    vi.mocked(fetchFlow).mockResolvedValueOnce(message());
    await own.startFromEntry("automation.message");
    const draft = own.fresh;
    if (!draft) throw new Error("no draft");

    const made = own.makeSlotAt(draft, {
      listPath: ["actions"],
      from: 1,
      count: 1,
      name: "Licht",
      keepSteps: false,
    });

    expect(own.fresh?.thingValues[made?.key ?? ""]).toEqual([
      { action: "light.turn_on", target: { entity_id: "light.flur" } },
    ]);
  });
});
