// @vitest-environment jsdom
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { effectScope, shallowRef } from "vue";

import { useFlowFoldsStore } from "@/stores/flowFoldsStore";
import type { DisplayFlow } from "@/types/editor";

import { useFlowSection } from "../useFlowSection";

const FLOW_ID = "automation.licht";

/** A flow of `count` action blocks, the last one with a step of its own inside. */
const flowOf = (count: number): DisplayFlow =>
  ({
    triggers: [],
    conditions: [],
    actions: Array.from({ length: count - 1 }, (_, index) => ({
      id: `actions.${index}`,
      kind: "action",
      branches:
        index === count - 2
          ? [{ label: "", blocks: [{ id: `actions.${index}.then.0`, branches: [] }] }]
          : [],
    })),
  }) as unknown as DisplayFlow;

function setup(count: number, flowId = FLOW_ID) {
  const scope = effectScope();
  const flow = shallowRef(flowOf(count));
  const section = scope.run(() => useFlowSection({ flowId: () => flowId, flow }))!;
  return { flow, close: () => scope.stop(), store: useFlowFoldsStore(), ...section };
}

describe("useFlowSection", () => {
  beforeEach(() => {
    localStorage.clear();
    setActivePinia(createPinia());
  });

  it("starts open up to 40 steps and folded above", () => {
    expect(setup(40).isFlowShown.value).toBe(true);
    expect(setup(41, "automation.lang").isFlowShown.value).toBe(false);
  });

  it("a jump opens the folded section, and the user's fold holds until the next jump", () => {
    const section = setup(41);

    section.openAround("actions.3");
    expect(section.isFlowShown.value).toBe(true);
    section.toggleFlow();
    expect(section.isFlowShown.value).toBe(false);

    section.openAround("actions.3");
    expect(section.isFlowShown.value).toBe(true);
  });

  it("stays as it is over a change of the tab, until another page opens", () => {
    const section = setup(41);
    section.toggleFlow();
    section.close();
    expect(setup(41).isFlowShown.value).toBe(true);

    section.store.endView();
    expect(setup(41).isFlowShown.value).toBe(false);
  });

  it("does not fold by itself when the flow grows over 40 steps", () => {
    const section = setup(40);
    section.flow.value = flowOf(41);

    expect(section.isFlowShown.value).toBe(true);
    section.close();
    expect(setup(41).isFlowShown.value).toBe(true);
  });

  it("opens the folded blocks around a place for the view and leaves them open (Fund 46)", () => {
    const section = setup(4);
    const { store } = section;
    store.setFolded({ flowId: FLOW_ID, places: ["actions.0", "actions.2"] });

    section.openAround("actions.2.then.0");
    expect([...store.openedOf(FLOW_ID)]).toEqual(["actions.2"]);
    section.openAround("actions.1");

    expect([...store.openedOf(FLOW_ID)]).toEqual(["actions.2"]);
    // What the user folded stays kept: the next time the page opens it is folded again
    expect([...store.foldedOf(FLOW_ID)]).toEqual(["actions.0", "actions.2"]);
  });
});
