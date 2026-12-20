// @vitest-environment jsdom
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope, nextTick, ref } from "vue";

import { PREFERENCES } from "@/constants/preferences";
import { MAX_FOLDED_FLOWS, useFlowFoldsStore } from "@/stores/flowFoldsStore";

import { FOLD_DWELL_MS, FOLDED_HEAD_ATTRIBUTE, useFlowFolds } from "../useFlowFolds";

const FLOW_ID = "automation.licht";

function setup({ flowId = FLOW_ID } = {}) {
  const scope = effectScope();
  const id = ref(flowId);
  const folds = scope.run(() => useFlowFolds({ flowId: id }))!;

  return { folds, id, scope, store: useFlowFoldsStore() };
}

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

  it("folds a block the app opened for the view with one click, and keeps what is kept", () => {
    const { folds, store } = setup();
    folds.toggle("actions.0");
    store.openForView({ flowId: FLOW_ID, places: ["actions.0"] });
    expect(folds.isFolded("actions.0")).toBe(false);
    expect([...folds.folded.value]).toEqual(["actions.0"]);

    folds.toggle("actions.0");
    expect(folds.isFolded("actions.0")).toBe(true);
    expect([...folds.folded.value]).toEqual(["actions.0"]);
  });

  it("folds a block with one click also when it came to stand open for good meanwhile", () => {
    const { folds, store } = setup();
    folds.toggle("actions.0");
    store.openForView({ flowId: FLOW_ID, places: ["actions.0"] });
    store.setFolded({ flowId: FLOW_ID, places: [] });

    folds.toggle("actions.0");
    expect(folds.isFolded("actions.0")).toBe(true);
  });

  it("stays open for the view while its components are built anew (a change of the tab, Fund 46)", () => {
    const { folds, store, scope } = setup();
    folds.toggle("actions.0");
    store.openForView({ flowId: FLOW_ID, places: ["actions.0"] });
    scope.stop();
    expect(setup().folds.isFolded("actions.0")).toBe(false);

    // Another page: the next time it is folded as the user had it
    store.endView();
    expect(setup().folds.isFolded("actions.0")).toBe(true);
  });

  it("takes what is open for the view along with the user's changes, and keeps it folded", () => {
    const { folds, store } = setup();
    folds.toggle("actions.1");
    store.openForView({ flowId: FLOW_ID, places: ["actions.1"] });

    folds.follow({ type: "move", listPath: ["actions"], from: 1, to: 0 });
    expect(folds.isFolded("actions.0")).toBe(false);
    // A step added there: in sight already, so the user's fold is not given up for it
    folds.follow({ type: "insert", listPath: ["actions", 0, "then"], item: {} });
    expect([...folds.folded.value]).toEqual(["actions.0"]);
    expect(folds.isFolded("actions.0")).toBe(false);
  });

  it("gives a deleted block back open for the view, on its page only (Rückgängig)", () => {
    const { folds, store } = setup();
    const removal = { type: "remove" as const, listPath: ["actions"], index: 1 };
    const back = { type: "putBack" as const, listPath: ["actions"], index: 1, item: {} };
    const path = ["actions", 1];
    for (const isPageOpen of [true, false]) {
      store.setFolded({ flowId: FLOW_ID, places: ["actions.1"] });
      store.openForView({ flowId: FLOW_ID, places: ["actions.1"] });
      const inside = store.insideOf({ flowId: FLOW_ID, path });
      folds.follow(removal);
      if (!isPageOpen) store.endView();
      store.putBack({ flowId: FLOW_ID, change: back, path, inside });

      expect(store.foldedOf(FLOW_ID).has("actions.1")).toBe(true);
      expect(folds.isFolded("actions.1")).toBe(!isPageOpen);
    }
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
