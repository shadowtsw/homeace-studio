// @vitest-environment jsdom
import { createPinia, setActivePinia } from "pinia";
import { computed, effectScope, nextTick, ref } from "vue";
import { describe, expect, it, vi } from "vitest";

import { useLookupsStore } from "@/stores/lookupsStore";
import type { DisplayFlow } from "@/types/editor";

import { useOptionMarks } from "../useOptionMarks";

vi.mock("@/composables/texts/useStateText", () => ({
  useStateText:
    () =>
    ({ state }: { state: string }) =>
      state,
}));

/** A flow with one action that sets an option of a selection. */
function flowWith(value: string): DisplayFlow {
  const editor = {
    type: "values",
    isOwnOnly: true,
    isSingle: true,
    stateOf: { entityIds: ["input_select.phase"] },
  };
  const chip = { edit: { path: [], title: "", value, isRemovable: false, editor } };
  const block = { chips: [chip], defaults: [], addable: [], branches: [] };

  return { triggers: [], conditions: [], actions: [block] } as unknown as DisplayFlow;
}

describe("useOptionMarks", () => {
  it("asks for the entity list once, also when HA answers with an empty one", async () => {
    setActivePinia(createPinia());
    const lookups = useLookupsStore();
    const load = vi.fn<() => Promise<void>>().mockImplementation(async () => {
      lookups.entities = [];
    });
    lookups.loadEntities = load;

    const flow = ref(flowWith("a"));
    const scope = effectScope();
    const marked = scope.run(() => useOptionMarks(computed(() => flow.value)))!;

    for (const value of ["b", "c", "d"]) {
      expect(marked.value).not.toBeNull();
      await nextTick();
      flow.value = flowWith(value);
    }
    scope.stop();

    expect(load).toHaveBeenCalledTimes(1);
  });
});
