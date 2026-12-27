// @vitest-environment jsdom
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { effectScope, nextTick, shallowRef } from "vue";

import { useFlowFoldsStore } from "@/stores/flowFoldsStore";
import type { DisplayBlock, DisplayFlow } from "@/types/editor";
import type { BlockRunState, BlockRunStatus } from "@/utils/runs/runStates";

import { useFlowFolds } from "../useFlowFolds";
import { useRunFolds } from "../useRunFolds";

const FLOW_ID = "automation.licht";

const block = (id: string, blocks: DisplayBlock[] = []): DisplayBlock =>
  ({ id, branches: blocks.length > 0 ? [{ label: "", blocks }] : [] }) as unknown as DisplayBlock;

/** Three "Wenn / Dann", the first with another one inside. */
const flow = {
  triggers: [],
  conditions: [],
  actions: [
    block("actions.0", [
      block("actions.0.then.0", [block("actions.0.then.0.then.0")]),
      block("actions.0.then.1"),
    ]),
    block("actions.1", [block("actions.1.then.0")]),
    block("actions.2", [block("actions.2.then.0")]),
  ],
} as unknown as DisplayFlow;

/** What a run did: the steps it took, the rest not reached. */
const runOf = (...ids: string[]) =>
  new Map(
    ["actions.0.then.1", "actions.0.then.0.then.0", "actions.1.then.0", "actions.2.then.0"].map(
      (id): [string, BlockRunState] => [
        id,
        { status: (ids.includes(id) ? "done" : "notReached") as BlockRunStatus } as BlockRunState,
      ],
    ),
  );

/** The flow tab; `close` as when another tab is opened. */
function openTab({
  showing = 1,
  isShownAgain = false,
  run = null,
}: { showing?: number; isShownAgain?: boolean; run?: ReturnType<typeof runOf> | null } = {}) {
  const scope = effectScope();
  const states = shallowRef(run);
  const shown = shallowRef(showing);
  const folds = scope.run(() => {
    useRunFolds({
      flowId: () => FLOW_ID,
      flow: () => flow,
      showing: () => shown.value,
      isShownAgain: () => isShownAgain,
      states: () => states.value,
    });
    return useFlowFolds({ flowId: shallowRef(FLOW_ID) });
  })!;

  return {
    folds,
    close: () => scope.stop(),
    async show(next: ReturnType<typeof runOf> | null, number = shown.value): Promise<void> {
      states.value = next;
      shown.value = number;
      await nextTick();
    },
    open: () =>
      ["actions.0", "actions.0.then.0", "actions.1", "actions.2"].filter(
        (id) => !folds.isFolded(id),
      ),
  };
}

describe("useRunFolds: what a shown run opens stays open (0.17.1, Fund 46)", () => {
  beforeEach(() => {
    localStorage.clear();
    setActivePinia(createPinia());
    const places = ["actions.0", "actions.0.then.0", "actions.1", "actions.2"];
    useFlowFoldsStore().setFolded({ flowId: FLOW_ID, places });
  });

  it("opens the folded blocks it reached, for the view only", async () => {
    const tab = openTab();
    await tab.show(runOf("actions.0.then.1"));

    expect(tab.open()).toEqual(["actions.0"]);
    expect(tab.folds.folded.value.size).toBe(4);
  });

  it("leaves them open when it is hidden, and another run adds its own", async () => {
    const tab = openTab({ run: runOf("actions.0.then.1") });
    await tab.show(null);
    expect(tab.open()).toEqual(["actions.0"]);

    await tab.show(runOf("actions.1.then.0"), 2);
    expect(tab.open()).toEqual(["actions.0", "actions.1"]);
  });

  it("does not open again what the user folded: the flow changed, the run went on, the tab came back", async () => {
    const tab = openTab({ run: runOf("actions.0.then.1") });
    tab.folds.toggle("actions.0");
    expect(tab.open()).toEqual([]);

    // Worked out anew with the same run
    await tab.show(runOf("actions.0.then.1"));
    expect(tab.open()).toEqual([]);
    // The running run goes on: in the folded block too, and into another one
    await tab.show(runOf("actions.0.then.1", "actions.0.then.0.then.0", "actions.1.then.0"));
    expect(tab.open()).toEqual(["actions.0.then.0", "actions.1"]);
    expect(tab.folds.isFolded("actions.0")).toBe(true);

    tab.close();
    const again = openTab({ run: runOf("actions.0.then.1", "actions.1.then.0") });
    expect(again.open()).toEqual(["actions.0.then.0", "actions.1"]);
  });

  it("does not open what the user folded himself while the run is shown", async () => {
    useFlowFoldsStore().setFolded({ flowId: FLOW_ID, places: [] });
    const tab = openTab({ run: runOf("actions.1.then.0") });
    tab.folds.toggle("actions.1");
    await tab.show(runOf("actions.1.then.0"));

    expect(tab.folds.isFolded("actions.1")).toBe(true);
  });

  it("does not take a moved block for one the run reached", async () => {
    const tab = openTab({ run: runOf("actions.0.then.1", "actions.1.then.0") });
    expect(tab.open()).toEqual(["actions.0", "actions.1"]);

    // The third one goes to the second place, where the run's marks stand now
    tab.folds.follow({ type: "move", listPath: ["actions"], from: 2, to: 1 });
    await tab.show(runOf("actions.0.then.1", "actions.1.then.0"));

    expect(tab.open()).toEqual(["actions.0", "actions.2"]);
  });

  it("opens them again when the run is shown again", async () => {
    const tab = openTab({ run: runOf("actions.0.then.1") });
    tab.folds.toggle("actions.0");
    await tab.show(runOf("actions.0.then.1"), 2);

    expect(tab.open()).toEqual(["actions.0"]);
  });

  it("opens nothing for a run that comes back with its tab, but what it reaches from then on", async () => {
    openTab({ run: runOf("actions.0.then.1") }).close();
    // Another entry was looked at meanwhile
    useFlowFoldsStore().endView();

    const tab = openTab({ isShownAgain: true });
    await tab.show(runOf("actions.0.then.1"));
    expect(tab.open()).toEqual([]);

    await tab.show(runOf("actions.0.then.1", "actions.1.then.0"));
    expect(tab.open()).toEqual(["actions.1"]);
  });
});
