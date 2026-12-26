// @vitest-environment jsdom
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { emptyRecipe, type Recipe } from "@/core/blueprints/recipe/recipe";
import { createOwnBlueprint, saveOwnBlueprint } from "@/services/blueprintsService";
import { fetchFlow } from "@/services/editorService";
import { useFlowUndoStore } from "@/stores/flowUndoStore";
import { useOwnBlueprintStore, type OwnDraft } from "@/stores/ownBlueprintStore";
import { useToastStore } from "@/stores/toastStore";
import type { Flow, FlowChange } from "@/types/editor";
import { blueprintKey } from "@/utils/blueprints/blueprintList";
import { ownFlowId } from "@/utils/blueprints/ownFlowId";
import { ownPutBack, ownState } from "@/utils/blueprints/ownPutBack";
import { plainCopy } from "@/utils/plainCopy";

vi.mock("@/services/editorService", () => ({ fetchFlow: vi.fn<() => Promise<Flow>>() }));
vi.mock("@/services/blueprintsService", async (original) => ({
  ...(await original<object>()),
  createOwnBlueprint: vi.fn<() => Promise<unknown>>(),
  saveOwnBlueprint: vi.fn<() => Promise<unknown>>(),
  fetchDevices: vi.fn<() => Promise<unknown>>(() => Promise.resolve([])),
}));
vi.mock("@/stores/blueprintsStore", () => ({
  useBlueprintsStore: () => ({
    load: () => Promise.resolve(),
    read: () => Promise.resolve(),
    readOf: () => null,
  }),
}));

const HALL = { domain: "automation", path: "homeace/hall.yaml" } as const;
const OTHER = { domain: "automation", path: "homeace/other.yaml" } as const;
const recipe = (): Recipe => ({
  ...emptyRecipe("automation"),
  name: "Hall",
  flow: { triggers: [], conditions: [], actions: [{ delay: 1 }, { delay: 2 }, { delay: 3 }] },
});
const actionsOf = (draft: OwnDraft | undefined) => plainCopy(draft?.recipe.flow.actions);

const own = () => useOwnBlueprintStore();
const offers = () => useToastStore().toasts.filter((toast) => toast.undo);

/** "Löschen" of the first step, as the page sends it (`useRecipeFlowEdit`). */
function deleteStep(draft: OwnDraft, flowId: string): void {
  const change: FlowChange = { type: "remove", listPath: ["actions"], index: 0 };
  const before = ownState(draft);
  own().changeFlow(draft, change);
  const putBack = ownPutBack({ draft, change, before, after: ownState(draft) });
  useFlowUndoStore().changed({ flowId, change, putBack });
}

/** "Blueprint daraus machen" of an automation with the same steps. */
async function startNew() {
  vi.mocked(fetchFlow).mockResolvedValueOnce({
    entityId: "automation.hall",
    kind: "automation",
    config: { alias: "Hall", triggers: [], actions: recipe().flow.actions },
  } as unknown as Flow);
  await own().startFromEntry("automation.hall");
  return own().fresh!;
}

/** Review finding 3 (Session 119): „Rückgängig gemacht“ was said though its draft was gone. */
describe("„Rückgängig“ of a deleted step ends with the draft of the own blueprint (0.17.1)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.mocked(saveOwnBlueprint)
      .mockReset()
      .mockResolvedValue({} as never);
    vi.mocked(createOwnBlueprint)
      .mockReset()
      .mockResolvedValue({ ...HALL } as never);
  });

  it.each([
    ["discard", (draft: OwnDraft) => own().discard(draft)],
    ["restoreInto", (draft: OwnDraft) => own().restoreInto(draft, { recipe: recipe(), number: 1 })],
    ["forget (the blueprint was deleted)", () => own().forget(HALL)],
    ["save", (draft: OwnDraft) => own().save(draft)],
  ] as const)("ends with %s, also while another page is open", async (_name, end) => {
    const draft = own().draftFor(HALL, recipe());
    deleteStep(draft, blueprintKey(HALL));
    expect(offers()).toHaveLength(1);

    await end(draft);

    expect(offers()).toHaveLength(0);
  });

  it("ends with the page of a new one", async () => {
    const draft = await startNew();
    deleteStep(draft, ownFlowId(draft));
    expect(offers()).toHaveLength(1);

    own().dropFresh();

    expect(offers()).toHaveLength(0);
  });

  it("ends when a new one is saved", async () => {
    const draft = await startNew();
    deleteStep(draft, ownFlowId(draft));

    await own().save(draft);

    expect(offers()).toHaveLength(0);
  });

  it("ends once it is saved, not before: refused, it is still there and works", async () => {
    const draft = own().draftFor(HALL, recipe());
    deleteStep(draft, blueprintKey(HALL));
    vi.mocked(saveOwnBlueprint).mockRejectedValueOnce(new Error("refused"));

    await expect(own().save(draft)).rejects.toThrow("refused");

    expect(offers()).toHaveLength(1);
    offers()[0]?.undo?.();
    expect(actionsOf(draft)).toEqual(recipe().flow.actions);
    expect(own().isDirty(draft)).toBe(false);
  });

  it("stays for another blueprint, and works there from any page", () => {
    const draft = own().draftFor(HALL, recipe());
    const other = own().draftFor(OTHER, recipe());
    deleteStep(draft, blueprintKey(HALL));
    deleteStep(other, blueprintKey(OTHER));

    own().forget(HALL);

    expect(offers()).toHaveLength(1);
    offers()[0]?.undo?.();
    expect(actionsOf(other)).toEqual(recipe().flow.actions);
  });

  it("taking back the last change keeps the other offers of the flow", () => {
    const draft = own().draftFor(HALL, recipe());
    deleteStep(draft, blueprintKey(HALL));
    deleteStep(draft, blueprintKey(HALL));

    offers()[1]?.undo?.();
    offers()[0]?.undo?.();

    expect(actionsOf(draft)).toEqual(recipe().flow.actions);
    expect(own().isDirty(draft)).toBe(false);
  });
});
