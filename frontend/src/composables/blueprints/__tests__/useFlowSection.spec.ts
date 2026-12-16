import { describe, expect, it } from "vitest";
import { ref } from "vue";

import type { DisplayFlow } from "@/types/editor";

import { useFlowSection } from "../useFlowSection";

/** A flow of `count` plain action blocks. */
const flowOf = (count: number): DisplayFlow =>
  ({
    triggers: [],
    conditions: [],
    actions: Array.from({ length: count }, (_, index) => ({
      id: `actions.${index}`,
      kind: "action",
      branches: [],
    })),
  }) as unknown as DisplayFlow;

function setup(count: number) {
  const pointedAt = ref<string | null>(null);
  const section = useFlowSection({ flow: ref(flowOf(count)), pointedAt });
  return { pointedAt, ...section };
}

describe("useFlowSection", () => {
  it("starts open up to 40 steps and folded above", () => {
    expect(setup(40).isFlowShown.value).toBe(true);
    expect(setup(41).isFlowShown.value).toBe(false);
  });

  it("opens a folded section for the view while a place is pointed at, then folds it again", () => {
    const section = setup(41);

    section.pointedAt.value = "actions.3";
    expect(section.isFlowShown.value).toBe(true);
    section.pointedAt.value = "actions.9";
    expect(section.isFlowShown.value).toBe(true);
    section.pointedAt.value = null;
    expect(section.isFlowShown.value).toBe(false);
  });

  it("keeps the user's own state: a header click while open for the view only ends the view", () => {
    const section = setup(41);

    section.pointedAt.value = "actions.3";
    section.toggleFlow();
    expect(section.isFlowShown.value).toBe(false);
    section.toggleFlow();
    expect(section.isFlowShown.value).toBe(true);
    section.pointedAt.value = null;
    expect(section.isFlowShown.value).toBe(true);
  });

  it("leaves a section the user opened open when nothing is pointed at any more", () => {
    const section = setup(41);

    section.toggleFlow();
    section.pointedAt.value = "actions.1";
    section.pointedAt.value = null;
    expect(section.isFlowShown.value).toBe(true);
    section.toggleFlow();
    expect(section.isFlowShown.value).toBe(false);
  });

  it("opens for good when asked (the share page shows a step)", () => {
    const section = setup(41);

    section.pointedAt.value = "actions.3";
    section.openFlow();
    section.pointedAt.value = null;
    expect(section.isFlowShown.value).toBe(true);
  });
});
