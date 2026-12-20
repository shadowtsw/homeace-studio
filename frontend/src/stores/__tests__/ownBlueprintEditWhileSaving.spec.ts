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
import { ownChanges } from "@/utils/blueprints/ownChanges";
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
/** What is done while the list is read after saving. */
const onListRead = vi.hoisted(() => ({ run: (): void => undefined }));
/** What reading the file after saving gives. */
const readBack = vi.hoisted(() => ({ value: {} as unknown }));
vi.mock("@/stores/blueprintsStore", () => ({
  useBlueprintsStore: () => ({
    load: () => Promise.resolve().then(() => onListRead.run()),
    read: () => Promise.resolve(),
    readOf: () => readBack.value,
  }),
}));

const HALL = { domain: "automation", path: "homeace/hall.yaml" } as const;
const KEY = blueprintKey(HALL);
const recipe = (): Recipe => ({
  ...emptyRecipe("automation"),
  name: "Hall",
  flow: { triggers: [], conditions: [], actions: [{ delay: 1 }, { delay: 2 }, { delay: 3 }] },
});

const own = () => useOwnBlueprintStore();
const offers = () => useToastStore().toasts.filter((toast) => toast.undo);
const errors = () => useToastStore().toasts.filter((toast) => toast.tone === "error");
const delaysOf = (draft: Pick<OwnDraft, "recipe"> | undefined) =>
  ((draft?.recipe.flow.actions ?? []) as { delay: number }[]).map(({ delay }) => delay);

/** "Löschen" of the first step, as the page sends it (`useRecipeFlowEdit`). */
function deleteStep(draft: OwnDraft): void {
  const change: FlowChange = { type: "remove", listPath: ["actions"], index: 0 };
  const before = ownState(draft);
  own().changeFlow(draft, change);
  const putBack = ownPutBack({ draft, change, before, after: ownState(draft) });
  useFlowUndoStore().changed({ flowId: ownFlowId(draft), change, putBack });
}

/** The next save waits until the test lets Home Assistant answer. */
function hold(service: typeof saveOwnBlueprint | typeof createOwnBlueprint) {
  let answer: () => void = () => undefined;
  let refuse: () => void = () => undefined;
  vi.mocked(service as () => Promise<unknown>).mockReturnValueOnce(
    new Promise((resolve, reject) => {
      answer = () => resolve({ ...HALL, fileHash: "saved hash" });
      refuse = () => reject(new Error("refused"));
    }),
  );
  return { answer: () => answer(), refuse: () => refuse() };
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

beforeEach(() => {
  setActivePinia(createPinia());
  vi.mocked(saveOwnBlueprint).mockReset();
  vi.mocked(createOwnBlueprint).mockReset();
  onListRead.run = () => undefined;
  readBack.value = { status: "ok", view: { fileHash: "new hash" } };
});

/** Review finding 2 (Session 119), for own blueprints: work done while saving was thrown away. */
describe("an own blueprint changed on while its version is saved (0.17.1)", () => {
  it("what was changed since sending stays as the next changes, on the saved version", async () => {
    const draft = own().draftFor(HALL, recipe(), "old hash");
    deleteStep(draft);
    own().editIdentity(draft, "author", "Anna");
    const { answer } = hold(saveOwnBlueprint);
    const saving = own().save(draft);
    own().editIdentity(draft, "name", "Hall at night");
    answer();
    await saving;

    expect(vi.mocked(saveOwnBlueprint).mock.calls[0]?.[0].recipe.name).toBe("Hall");
    expect(own().drafts[KEY]?.recipe.name).toBe("Hall at night");
    expect([...own().dirtyKeys]).toEqual([KEY]);
    // The step deleted and the author are saved: the save line names the name only
    expect(ownChanges(draft)).toEqual([{ kind: "identity", field: "name" }]);
    // The file moved on by this save, not by someone else
    expect(draft.baseHash).toBe("saved hash");
  });

  it.each([
    ["failed", { status: "error", error: new Error("no answer") }],
    ["found what someone else wrote since", { status: "ok", view: { fileHash: "someone else's" } }],
  ])("reading it back %s: the draft still stands on what was saved", async (_name, read) => {
    const draft = own().draftFor(HALL, recipe(), "old hash");
    own().editIdentity(draft, "author", "Anna");
    const { answer } = hold(saveOwnBlueprint);
    const saving = own().save(draft);
    own().editIdentity(draft, "name", "Hall at night");
    readBack.value = read;
    answer();
    await saving;

    // A later change by someone else is told by this hash (`isBehind`)
    expect(draft.baseHash).toBe("saved hash");
  });

  it("Home Assistant could not hand the file back after writing: the hash as read counts", async () => {
    const draft = own().draftFor(HALL, recipe(), "old hash");
    own().editIdentity(draft, "author", "Anna");
    vi.mocked(saveOwnBlueprint).mockResolvedValueOnce({ fileHash: null } as never);
    onListRead.run = () => own().editIdentity(draft, "name", "Hall at night");

    await own().save(draft);

    expect(draft.baseHash).toBe("new hash");
  });

  it("nothing changed since sending: the draft is done, as before", async () => {
    const draft = own().draftFor(HALL, recipe());
    deleteStep(draft);
    vi.mocked(saveOwnBlueprint).mockResolvedValueOnce({} as never);

    await own().save(draft);

    expect(own().drafts[KEY]).toBeUndefined();
  });

  it("a step deleted while saving keeps its „Rückgängig“, and back there nothing is left", async () => {
    const draft = own().draftFor(HALL, recipe());
    // A place for own steps made before: the save line forgets it, the way back must not trip over it
    own().makeSlotAt(draft, {
      listPath: ["actions"],
      from: 2,
      count: 1,
      name: "Danach",
      keepSteps: true,
    });
    const { answer } = hold(saveOwnBlueprint);
    const saving = own().save(draft);
    const sent = plainCopy(draft.recipe);
    deleteStep(draft);
    answer();
    await saving;

    expect(ownChanges(draft)).toEqual([{ kind: "step", op: "removed" }]);
    expect(offers()).toHaveLength(1);
    // Something else done since: only the step goes back
    own().editIdentity(draft, "author", "Anna");
    offers()[0]?.undo?.();

    expect(errors()).toHaveLength(0);
    expect(plainCopy(draft.recipe)).toEqual({ ...sent, author: "Anna" });
    own().editIdentity(draft, "author", "");
    expect(own().isDirty(draft)).toBe(false);
  });

  it("„Rückgängig“ while it is saved: the step is back, and the save line calls it added", async () => {
    const draft = own().draftFor(HALL, recipe());
    deleteStep(draft);
    const { answer } = hold(saveOwnBlueprint);
    const saving = own().save(draft);
    offers()[0]?.undo?.();
    expect(delaysOf(draft)).toEqual([1, 2, 3]);
    answer();
    await saving;

    expect(delaysOf({ recipe: draft.base })).toEqual([2, 3]);
    expect(delaysOf(draft)).toEqual([1, 2, 3]);
    expect(ownChanges(draft)).toEqual([{ kind: "step", op: "added" }]);
    expect(offers()).toHaveLength(0);
    expect(errors()).toHaveLength(0);
  });

  it("…with more changed meanwhile: only that step is back, the others keep their „Rückgängig“", async () => {
    const draft = own().draftFor(HALL, recipe());
    deleteStep(draft);
    const { answer } = hold(saveOwnBlueprint);
    const saving = own().save(draft);
    deleteStep(draft);
    offers()[0]?.undo?.();
    expect(delaysOf(draft)).toEqual([1, 3]);
    answer();
    await saving;

    expect(ownChanges(draft)).toEqual([
      { kind: "step", op: "removed" },
      { kind: "step", op: "added" },
    ]);
    offers()[0]?.undo?.();
    expect(delaysOf(draft)).toEqual([1, 2, 3]);
    expect(ownChanges(draft)).toEqual([{ kind: "step", op: "added" }]);
    expect(errors()).toHaveLength(0);
  });

  it("…and refused then: the draft is the one from before, nothing is left to save", async () => {
    const draft = own().draftFor(HALL, recipe());
    deleteStep(draft);
    const { refuse } = hold(saveOwnBlueprint);
    const saving = own().save(draft);
    offers()[0]?.undo?.();
    refuse();
    await expect(saving).rejects.toThrow("refused");

    expect(own().isDirty(draft)).toBe(false);
    expect(draft.sending).toBeUndefined();
  });

  it("„Verwerfen“ after that goes back to the version saved last", async () => {
    const draft = own().draftFor(HALL, recipe());
    deleteStep(draft);
    const { answer } = hold(saveOwnBlueprint);
    const saving = own().save(draft);
    deleteStep(draft);
    answer();
    await saving;
    own().discard(draft);

    expect(delaysOf(draft)).toEqual([2, 3]);
    expect(own().isDirty(draft)).toBe(false);
  });

  it("a version brought back while saving stays as the next change", async () => {
    const draft = own().draftFor(HALL, recipe());
    deleteStep(draft);
    deleteStep(draft);
    const { answer } = hold(saveOwnBlueprint);
    const saving = own().save(draft);
    own().restoreInto(draft, { recipe: recipe(), number: 1 });
    answer();
    await saving;

    expect(draft.restoredFrom).toBe(1);
    expect(delaysOf(own().drafts[KEY])).toEqual([1, 2, 3]);
    deleteStep(draft);
    expect(ownChanges(draft)).toContainEqual({ kind: "step", op: "removed" });
  });

  it("…and steps changed on it before Home Assistant answers are named, however many were sent", async () => {
    const draft = own().draftFor(HALL, recipe());
    deleteStep(draft);
    const { answer } = hold(saveOwnBlueprint);
    const saving = own().save(draft);
    own().restoreInto(draft, { recipe: recipe(), number: 1 });
    deleteStep(draft);
    answer();
    await saving;

    expect(draft.restoredFrom).toBe(1);
    expect(ownChanges(draft)).toEqual([{ kind: "step", op: "removed" }]);
  });

  it("the version just being saved brought back once more: that is the next change, too", async () => {
    const draft = own().draftFor(HALL, recipe());
    own().restoreInto(draft, { recipe: { ...recipe(), author: "Anna" }, number: 1 });
    const { answer } = hold(saveOwnBlueprint);
    const saving = own().save(draft);
    own().restoreInto(draft, { recipe: recipe(), number: 1 });
    answer();
    await saving;

    expect(draft.restoredFrom).toBe(1);
    expect(ownChanges(draft)).toEqual([{ kind: "identity", field: "author" }]);
  });

  it("refused: everything stays, what was sent and what came after", async () => {
    const draft = own().draftFor(HALL, recipe());
    deleteStep(draft);
    const { refuse } = hold(saveOwnBlueprint);
    const saving = own().save(draft);
    own().editIdentity(draft, "name", "Hall at night");
    refuse();
    await expect(saving).rejects.toThrow("refused");

    expect(ownChanges(draft)).toEqual([
      { kind: "identity", field: "name" },
      { kind: "step", op: "removed" },
    ]);
  });
});

describe("„Blueprint daraus machen“, changed on while it is saved the first time (0.17.1)", () => {
  /** Saved with three steps; the first one deleted before Home Assistant answered. */
  async function savedAndChanged() {
    const draft = await startNew();
    const { answer } = hold(createOwnBlueprint);
    const saving = own().save(draft);
    deleteStep(draft);
    answer();
    await saving;
    return draft;
  }

  it("stays open with the newer work, which goes into the next version", async () => {
    const draft = await savedAndChanged();

    expect(delaysOf({ recipe: vi.mocked(createOwnBlueprint).mock.calls[0]![0].recipe })).toEqual([
      1, 2, 3,
    ]);
    expect(delaysOf(draft)).toEqual([2, 3]);
    expect(own().fresh).toMatchObject({ target: HALL, savedAs: null });
    expect(ownChanges(draft)).toEqual([{ kind: "step", op: "removed" }]);
    expect(offers()).toHaveLength(1);

    vi.mocked(saveOwnBlueprint).mockResolvedValueOnce({} as never);
    await own().save(draft);

    expect(createOwnBlueprint).toHaveBeenCalledTimes(1);
    const [next] = vi.mocked(saveOwnBlueprint).mock.calls[0]!;
    expect(next.target).toEqual(HALL);
    expect(delaysOf(next)).toEqual([2, 3]);
    expect(own().fresh?.savedAs).toEqual(HALL);
    expect(own().isDirty(own().fresh)).toBe(false);
    expect(own().drafts[KEY]).toBeUndefined();
  });

  it("changed while the list is read after saving: that counts, too", async () => {
    const draft = await startNew();
    vi.mocked(createOwnBlueprint).mockResolvedValueOnce({ ...HALL } as never);
    onListRead.run = () => deleteStep(draft);

    await own().save(draft);

    expect(own().fresh?.savedAs).toBeNull();
    expect(own().isDirty(draft)).toBe(true);
  });

  it("the page left: the newer work waits at the blueprint, like every own blueprint's", async () => {
    await savedAndChanged();

    own().dropFresh();

    expect(own().fresh).toBeNull();
    expect([...own().dirtyKeys]).toEqual([KEY]);
    const kept = own().drafts[KEY]!;
    expect(delaysOf(kept)).toEqual([2, 3]);
    expect(kept.baseHash).toBe("saved hash");
    expect(offers()).toHaveLength(0);
    own().discard(kept);
    expect(delaysOf(kept)).toEqual([1, 2, 3]);
  });

  it("the page left while the next version is saved: what was done since waits on that version", async () => {
    const draft = await savedAndChanged();
    const { answer } = hold(saveOwnBlueprint);
    const saving = own().save(draft);
    own().editIdentity(draft, "author", "Anna");
    own().dropFresh();
    answer();
    await saving;

    const kept = own().drafts[KEY]!;
    expect(ownChanges(kept)).toEqual([{ kind: "identity", field: "author" }]);
    expect(delaysOf({ recipe: kept.base })).toEqual([2, 3]);
    expect(kept.sending).toBeUndefined();
  });

  it("the newer work thrown away: the page shows the saved one", async () => {
    const draft = await savedAndChanged();

    own().discard(draft);

    expect(delaysOf(draft)).toEqual([1, 2, 3]);
    expect(own().fresh?.savedAs).toEqual(HALL);
  });

  it("nothing changed: saved, as before", async () => {
    const draft = await startNew();
    vi.mocked(createOwnBlueprint).mockResolvedValueOnce({ ...HALL } as never);

    await own().save(draft);

    expect(own().fresh?.savedAs).toEqual(HALL);
    own().dropFresh();
    expect(own().drafts[KEY]).toBeUndefined();
  });

  it("another automation started instead ends „Rückgängig“ of the one before", async () => {
    deleteStep(await startNew());
    expect(offers()).toHaveLength(1);

    await startNew();

    expect(offers()).toHaveLength(0);
  });
});
