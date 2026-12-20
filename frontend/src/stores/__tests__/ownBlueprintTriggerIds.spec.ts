import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { PLACE_MODE } from "@/core/blueprints/recipe/ownEdit";
import { fetchFlow } from "@/services/editorService";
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

const asks = (id: unknown) => ({ condition: "trigger", id });

/** Two times of day; the first step waits, the second only runs in the morning. */
const times = (): Flow => ({
  entityId: "automation.times",
  kind: "automation",
  isEditable: true,
  entityNames: {},
  config: {
    id: "1",
    alias: "Times",
    triggers: [
      { trigger: "time", at: "07:00:00", id: "morgens" },
      { trigger: "time", at: "22:00:00", id: "abends" },
    ],
    actions: [{ delay: "00:00:05" }, asks("morgens"), { delay: "00:00:10" }],
  },
});

async function started() {
  const own = useOwnBlueprintStore();
  vi.mocked(fetchFlow).mockResolvedValueOnce(times());
  await own.startFromEntry("automation.times");
  if (!own.fresh) throw new Error("no draft");
  const draft = own.fresh;
  /** The step that asks for the trigger (or a later one) becomes a place for own steps. */
  const place = (keepSteps: boolean) =>
    own.makeSlotAt(draft, { listPath: ["actions"], from: 1, count: 2, name: "Danach", keepSteps });
  const rename = (index: number, value: string) =>
    own.changeFlow(draft, { type: "set", path: ["triggers", index, "id"], value });
  const defaultOf = (key = "?") =>
    draft.recipe.ingredients.find((item) => item.key === key)?.default;

  return { own, draft, place, rename, defaultOf };
}

/** A trigger's ID in an own blueprint goes into the steps of its places (Session 108, finding 4). */
describe("a trigger's new ID in an own blueprint", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
  });

  it("goes into the default of a place and into what the automation fills it with", async () => {
    const { own, draft, place, rename, defaultOf } = await started();
    const key = place(true)?.key;

    rename(0, "früh");

    expect(defaultOf(key)).toEqual([asks("früh"), { delay: "00:00:10" }]);
    expect(own.adoptValues(draft)[key ?? "?"]).toEqual([asks("früh"), { delay: "00:00:10" }]);
  });

  it("asks for both where another trigger keeps the old ID", async () => {
    const { place, rename, defaultOf } = await started();
    const key = place(true)?.key;

    rename(1, "morgens");
    rename(0, "früh");

    expect(defaultOf(key)).toEqual([asks(["morgens", "früh"]), { delay: "00:00:10" }]);
  });

  it("comes before the place: the automation's own steps ask for the ID of now", async () => {
    const { own, draft, place, rename, defaultOf } = await started();

    rename(0, "früh");
    // The flow's own condition follows by a change of its own, as the flow view sends it
    own.changeFlow(draft, { type: "set", path: ["actions", 1, "id"], value: "früh" });
    const key = place(false)?.key;

    expect(defaultOf(key)).toEqual([]);
    expect(own.adoptValues(draft)[key ?? "?"]).toEqual([asks("früh"), { delay: "00:00:10" }]);
  });

  // An ID given again: "morgens" → "früh", then "abends" → "morgens" (Session 111, finding 1)
  it("leaves a condition added afterwards alone: it asks for the ID of now already", async () => {
    const { own, draft, rename } = await started();
    rename(0, "früh");
    rename(1, "morgens");
    own.changeFlow(draft, { type: "insert", listPath: ["actions"], item: asks("morgens") });

    const made = own.makeSlotAt(draft, {
      listPath: ["actions"],
      from: 1,
      count: 3,
      name: "Danach",
      keepSteps: false,
    });

    // The automation's own one still means 07:00, the new one 22:00
    expect(own.adoptValues(draft)[made?.key ?? "?"]).toEqual([
      asks("früh"),
      { delay: "00:00:10" },
      asks("morgens"),
    ]);
  });

  it("is not copied with the trigger: the copy has none (finding 3)", async () => {
    const { own, draft, place, defaultOf } = await started();
    const key = place(true)?.key;

    own.changeFlow(draft, { type: "duplicate", listPath: ["triggers"], index: 0 });

    expect(draft.recipe.flow.triggers).toEqual([
      { trigger: "time", at: "07:00:00", id: "morgens" },
      { trigger: "time", at: "07:00:00" },
      { trigger: "time", at: "22:00:00", id: "abends" },
    ]);
    expect(defaultOf(key)).toEqual([asks("morgens"), { delay: "00:00:10" }]);
  });

  it("goes into a default set aside, which comes back when the place is optional again", async () => {
    const { own, draft, place, rename, defaultOf } = await started();
    const key = place(true)?.key ?? "?";

    own.setMode(draft, { key }, PLACE_MODE.required);
    rename(0, "früh");
    own.setMode(draft, { key }, PLACE_MODE.optional);

    expect(defaultOf(key)).toEqual([asks("früh"), { delay: "00:00:10" }]);
  });
});
