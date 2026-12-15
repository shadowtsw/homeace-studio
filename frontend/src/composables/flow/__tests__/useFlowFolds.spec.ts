// @vitest-environment jsdom
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope, nextTick, ref } from "vue";

import { PREFERENCES } from "@/constants/preferences";
import { MAX_FOLDED_FLOWS, useFlowFoldsStore } from "@/stores/flowFoldsStore";
import type { DisplayBlock, DisplayFlow } from "@/types/editor";
import type { BlockRunState } from "@/utils/runs/runStates";

import { FOLD_DWELL_MS, FOLDED_HEAD_ATTRIBUTE, useFlowFolds } from "../useFlowFolds";

function block(id: string, branches: DisplayBlock[][] = []): DisplayBlock {
  return {
    id,
    section: "action",
    icon: "mdi-x",
    title: id,
    chips: [],
    defaults: [],
    branches: branches.map((blocks) => ({ label: "", blocks, add: [] })),
    position: { listPath: [], index: 0, count: 1 },
    isDisabled: false,
    addable: [],
    isUnknown: false,
    raw: {},
  };
}

const flowOf = (actions: DisplayBlock[]): DisplayFlow => ({
  mode: "single",
  triggers: [],
  conditions: [],
  actions,
  add: {
    triggers: { section: "trigger", listPath: ["triggers"] },
    conditions: { section: "condition", listPath: ["conditions"] },
    actions: { section: "action", listPath: ["actions"] },
  },
});

const flow = flowOf([
  block("actions.0", [[block("actions.0.then.0", [[block("actions.0.then.0.parallel.0")]])]]),
  block("actions.1", [[block("actions.1.then.0")]]),
]);

function setup({
  flowId = "automation.licht",
  runStates = null as Map<string, BlockRunState> | null,
  showBlock = null as string | null,
} = {}) {
  const scope = effectScope();
  const id = ref(flowId);
  const runs = ref<ReadonlyMap<string, BlockRunState> | null>(runStates);
  const shown = ref<string | null>(showBlock);
  const folds = scope.run(() =>
    useFlowFolds({ flowId: id, flow: ref(flow), runStates: runs, showBlock: shown }),
  )!;

  return { folds, id, runs, shown, scope };
}

const ran = (status: BlockRunState["status"]): BlockRunState => ({
  status,
  error: null,
  value: null,
  wanted: null,
  of: null,
  delaySeconds: null,
  choice: null,
});

describe("useFlowFolds", () => {
  beforeEach(() => {
    localStorage.clear();
    setActivePinia(createPinia());
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("keeps the folded blocks per entry on this device, also after a reload", async () => {
    const { folds, id } = setup();
    folds.toggle("actions.1");

    expect(folds.isFolded("actions.1")).toBe(true);
    await nextTick();
    expect(JSON.parse(localStorage.getItem(PREFERENCES.flowFolded.storageKey) ?? "{}")).toEqual({
      "automation.licht": ["actions.1"],
    });

    // Another entry has its own; back again, it is still folded
    id.value = "automation.other";
    expect(folds.isFolded("actions.1")).toBe(false);
    id.value = "automation.licht";
    expect(folds.isFolded("actions.1")).toBe(true);

    // A new page (reload): read from the storage
    setActivePinia(createPinia());
    expect(setup().folds.isFolded("actions.1")).toBe(true);
  });

  it("forgets an entry without folded blocks and keeps at most the newest entries", async () => {
    const { folds } = setup();
    folds.toggle("actions.1");
    folds.toggle("actions.1");
    await nextTick();
    expect(localStorage.getItem(PREFERENCES.flowFolded.storageKey)).toBe("{}");

    const store = useFlowFoldsStore();
    for (let index = 0; index <= MAX_FOLDED_FLOWS; index += 1) {
      store.setFolded({ flowId: `automation.a${index}`, places: ["actions.0"] });
    }
    expect(store.foldedOf("automation.a0").size).toBe(0);
    expect(store.foldedOf(`automation.a${MAX_FOLDED_FLOWS}`).has("actions.0")).toBe(true);
  });

  it("takes only well-formed places from the storage", () => {
    localStorage.setItem(
      PREFERENCES.flowFolded.storageKey,
      JSON.stringify({ "automation.licht": ["actions.0", 7, "<img>", "actions.1.then.0"] }),
    );

    expect([...setup().folds.folded.value]).toEqual(["actions.0", "actions.1.then.0"]);
  });

  it("follows the user's own moves, and opens the blocks around a new block", () => {
    const { folds } = setup();
    folds.toggle("actions.1");
    folds.follow({ type: "move", listPath: ["actions"], from: 1, to: 0 });
    expect([...folds.folded.value]).toEqual(["actions.0"]);

    folds.follow({ type: "insert", listPath: ["actions", 0, "then"], item: {} });
    expect(folds.folded.value.size).toBe(0);
  });

  it("opens the folded blocks a shown run went into for the view only (Im Ablauf zeigen)", async () => {
    const { folds, runs } = setup();
    folds.toggle("actions.0");
    folds.toggle("actions.1");

    runs.value = new Map([
      ["actions.0.then.0", ran("done")],
      ["actions.1.then.0", ran("notReached")],
    ]);
    await nextTick();

    expect(folds.isFolded("actions.0")).toBe(false);
    expect(folds.isFolded("actions.1")).toBe(true);
    // What the user folded stays kept: a reload folds it again
    expect([...folds.folded.value]).toEqual(["actions.0", "actions.1"]);
    setActivePinia(createPinia());
    expect(setup().folds.isFolded("actions.0")).toBe(true);

    // Without the run shown, it is folded again
    runs.value = null;
    await nextTick();
    expect(folds.isFolded("actions.0")).toBe(true);
  });

  it("folds a block a run opened again with one click, and keeps it folded", async () => {
    const { folds, runs } = setup();
    folds.toggle("actions.0");
    runs.value = new Map([["actions.0.then.0", ran("done")]]);
    await nextTick();
    expect(folds.isFolded("actions.0")).toBe(false);

    folds.toggle("actions.0");
    expect(folds.isFolded("actions.0")).toBe(true);
    expect([...folds.folded.value]).toEqual(["actions.0"]);
  });

  it("opens the folded blocks around the block a page points at, for the view only (Fund 25)", () => {
    const { folds, shown } = setup();
    folds.toggle("actions.0");
    folds.toggle("actions.0.then.0");
    folds.toggle("actions.1");

    shown.value = "actions.0.then.0.parallel.0";
    expect(folds.isFolded("actions.0")).toBe(false);
    expect(folds.isFolded("actions.0.then.0")).toBe(false);
    expect(folds.isFolded("actions.1")).toBe(true);
    // What the user folded stays kept: a reload folds it again
    expect([...folds.folded.value]).toEqual(["actions.0", "actions.0.then.0", "actions.1"]);

    // Another place: the blocks of the first one fold again
    shown.value = "actions.1.then.0";
    expect(folds.isFolded("actions.0")).toBe(true);
    expect(folds.isFolded("actions.0.then.0")).toBe(true);
    expect(folds.isFolded("actions.1")).toBe(false);

    // Nothing pointed at any more: everything folded as kept
    shown.value = null;
    expect(folds.isFolded("actions.1")).toBe(true);
  });

  it("folds a block the page opened for the view again with one click, and keeps it folded", () => {
    const { folds, shown } = setup();
    folds.toggle("actions.1");
    shown.value = "actions.1.then.0";
    expect(folds.isFolded("actions.1")).toBe(false);

    folds.toggle("actions.1");
    expect(folds.isFolded("actions.1")).toBe(true);
    expect([...folds.folded.value]).toEqual(["actions.1"]);
  });

  it("opens a folded block a drag rests on, and not one it only passes (F2)", () => {
    vi.useFakeTimers();
    const { folds } = setup();
    folds.toggle("actions.0");
    folds.toggle("actions.1");
    const head = (id: string) => {
      const element = document.createElement("div");
      element.setAttribute(FOLDED_HEAD_ATTRIBUTE, id);
      const inner = document.createElement("span");
      element.append(inner);
      return inner;
    };

    // Passing over the first one
    folds.dwellOver(head("actions.0"));
    expect(folds.dwellId.value).toBe("actions.0");
    vi.advanceTimersByTime(FOLD_DWELL_MS - 1);
    folds.dwellOver(head("actions.1"));
    vi.advanceTimersByTime(FOLD_DWELL_MS - 1);
    expect(folds.isFolded("actions.0")).toBe(true);

    // Resting on the second one: it opens and stays open
    vi.advanceTimersByTime(1);
    expect(folds.isFolded("actions.1")).toBe(false);
    expect(folds.dwellId.value).toBeNull();

    // Leaving stops the wait
    folds.dwellOver(head("actions.0"));
    folds.endDwell();
    vi.advanceTimersByTime(FOLD_DWELL_MS);
    expect(folds.isFolded("actions.0")).toBe(true);
  });
});
