import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { checkAdopt } from "@/core/blueprints/recipe/adopt";
import { PLACE_MODE } from "@/core/blueprints/recipe/ownEdit";
import { fetchFlow } from "@/services/editorService";
import { useOwnBlueprintStore } from "@/stores/ownBlueprintStore";
import type { FixedPlace } from "@/utils/blueprints/ownPlaces";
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

/** A button turns on the hall lamp, then the kitchen lamp at 45 %. */
const lamps = (): Flow => ({
  entityId: "automation.lamps",
  kind: "automation",
  isEditable: true,
  entityNames: { "light.flur": "Flur", "light.kueche": "Küche" },
  config: {
    id: "1",
    alias: "Two lamps",
    triggers: [{ trigger: "event", event_type: "button" }],
    actions: [
      { action: "light.turn_on", target: { entity_id: "light.flur" } },
      {
        action: "light.turn_on",
        target: { entity_id: "light.kueche" },
        data: { brightness_pct: 45 },
      },
    ],
  },
});

const brightnessAt = (index: number): FixedPlace => ({
  path: `actions.${index}.data.brightness_pct`,
  blockId: `actions.${index}`,
  title: "Helligkeit",
  text: "45 %",
  icon: "mdi-brightness-6",
  edit: { path: ["actions", index, "data", "brightness_pct"], title: "Helligkeit" } as never,
  selector: { kind: "number", options: {} },
});

async function started() {
  const own = useOwnBlueprintStore();
  vi.mocked(fetchFlow).mockResolvedValueOnce(lamps());
  await own.startFromEntry("automation.lamps");
  if (!own.fresh) throw new Error("no draft");
  const keyOf = (name: string) =>
    own.fresh?.recipe.ingredients.find((item) => item.name === name)?.key ?? "?";
  return { own, draft: own.fresh, keyOf };
}

describe("switching over takes each ingredient's own value (review 16.12., finding 1)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
  });

  it("first step deleted: the kitchen keeps the kitchen lamp, not the deleted hall lamp", async () => {
    const { own, draft, keyOf } = await started();
    own.changeFlow(draft, { type: "remove", listPath: ["actions"], index: 0 });

    const values = own.adoptValues(draft);

    expect(values).toEqual({ [keyOf("Küche")]: "light.kueche" });
  });

  it("two steps swapped: each lamp keeps its own, and the dialog says it runs differently", async () => {
    const { own, draft, keyOf } = await started();
    own.changeFlow(draft, { type: "move", listPath: ["actions"], from: 0, to: 1 });

    const values = own.adoptValues(draft);

    expect(values).toEqual({ [keyOf("Flur")]: "light.flur", [keyOf("Küche")]: "light.kueche" });
    const check = checkAdopt({ recipe: plainCopy(draft.recipe), values, config: lamps().config });
    expect(check.isSame).toBe(false);
  });

  it("an opened fixed value keeps the automation's value after the steps before it moved", async () => {
    const { own, draft } = await started();
    const key = own.setMode(draft, { fixed: brightnessAt(1) }, PLACE_MODE.required) ?? "?";
    own.changeFlow(draft, { type: "remove", listPath: ["actions"], index: 0 });

    const values = own.adoptValues(draft);

    expect(values[key]).toBe(45);
    const check = checkAdopt({ recipe: plainCopy(draft.recipe), values, config: lamps().config });
    expect(check.missing).toEqual([]);
  });

  it("an ingredient for a new step has no value of the automation: switching over asks for it", async () => {
    const { own, draft } = await started();
    own.changeFlow(draft, {
      type: "insert",
      listPath: ["actions"],
      item: { action: "light.turn_on", target: { entity_id: "light.bad" } },
    });
    own.changeFlow(draft, { type: "move", listPath: ["actions"], from: 2, to: 0 });
    own.newIngredientAt(draft, {
      path: "actions.0.target.entity_id",
      name: "Bad",
      selector: { kind: "entity", options: {} },
    });

    const values = own.adoptValues(draft);

    expect(Object.keys(values).sort()).toEqual(
      draft.recipe.ingredients
        .filter((item) => item.name !== "Bad")
        .map((item) => item.key)
        .sort(),
    );
    expect(values).not.toHaveProperty("bad");
  });
});

describe("a new ingredient at a thing that stayed fixed keeps the automation's value (counter-review G1)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
  });

  /** The lamps, only when Anna comes home: the zone stays fixed in the recipe. */
  const homecoming = (): Flow => {
    const flow = lamps();
    const config = flow.config as { triggers: unknown[] };
    config.triggers = [
      { trigger: "zone", entity_id: "person.anna", zone: "zone.home", event: "enter" },
    ];
    return flow;
  };

  async function startedHome() {
    const own = useOwnBlueprintStore();
    vi.mocked(fetchFlow).mockResolvedValueOnce(homecoming());
    await own.startFromEntry("automation.lamps");
    if (!own.fresh) throw new Error("no draft");
    return { own, draft: own.fresh };
  }

  it("Neue Zutat at the zone: switching over is free and takes zone.home", async () => {
    const { own, draft } = await startedHome();
    const key = own.newIngredientAt(draft, {
      path: "triggers.0.zone",
      name: "Zone",
      selector: { kind: "entity", options: {} },
    });

    const values = own.adoptValues(draft);

    expect(values[key]).toBe("zone.home");
    const check = checkAdopt({
      recipe: plainCopy(draft.recipe),
      values,
      config: homecoming().config,
    });
    expect(check.missing).toEqual([]);
    expect(check.isSame).toBe(true);
  });

  it("a value changed in the draft first: switching over still takes the automation's own (G14)", async () => {
    const { own, draft } = await startedHome();
    own.changeFlow(draft, { type: "set", path: ["triggers", 0, "zone"], value: "zone.work" });
    const key = own.newIngredientAt(draft, {
      path: "triggers.0.zone",
      name: "Zone",
      selector: { kind: "entity", options: {} },
    });

    expect(own.adoptValues(draft)[key]).toBe("zone.home");
  });

  it("a target that stayed fixed, its step moved: the new target ingredient takes the whole target", async () => {
    const own = useOwnBlueprintStore();
    const flow = lamps();
    (flow.config as { actions: unknown[] }).actions.push({
      action: "light.turn_off",
      target: { entity_id: "all" },
    });
    vi.mocked(fetchFlow).mockResolvedValueOnce(flow);
    await own.startFromEntry("automation.lamps");
    const draft = own.fresh;
    if (!draft) throw new Error("no draft");
    own.changeFlow(draft, { type: "move", listPath: ["actions"], from: 2, to: 0 });

    const key = own.newIngredientAt(draft, {
      path: "actions.0.target.entity_id",
      name: "Alle",
      selector: { kind: "target", options: {} },
    });

    expect(own.adoptValues(draft)[key]).toEqual({ entity_id: "all" });
  });
});
