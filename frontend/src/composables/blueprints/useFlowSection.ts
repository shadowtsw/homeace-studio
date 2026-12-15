import { computed, ref, watch, type Ref } from "vue";

import type { DisplayFlow } from "@/types/editor";
import { countBlocks } from "@/utils/blueprints/recipeFlow";

/** A flow of up to this many steps starts open while filling in. */
const OPEN_FLOW_UP_TO = 40;

type UseFlowSectionOptions = {
  flow: Readonly<Ref<DisplayFlow | null>>;
  /** The step the page points at (the marked place), or null. */
  pointedAt: Readonly<Ref<string | null>>;
};

/**
 * The section "Ablauf · n Schritte" under the tiles of a page that fills in a blueprint (0.17.0,
 * Fund 25 question 1). A large flow starts folded. A tile with a place in the flow opens the section
 * for the view only, so the jump has somewhere to go; when nothing is pointed at any more it is
 * folded as the user had it. The user's own state (`isOpen`) never changes by that: the same rule
 * as for the folded blocks around the place (`useFlowFolds`, `openForPlace`).
 */
export function useFlowSection({ flow, pointedAt }: UseFlowSectionOptions) {
  const stepCount = computed(() => (flow.value ? countBlocks(flow.value) : 0));
  const isOpen = ref(stepCount.value <= OPEN_FLOW_UP_TO);
  /** Open for the view only: while a place is pointed at; never kept. */
  const isOpenForView = ref(false);

  // At once, so the page can scroll to the place as soon as it has set it
  watch(
    pointedAt,
    (block) => {
      isOpenForView.value = block !== null && !isOpen.value;
    },
    { flush: "sync", immediate: true },
  );

  const isFlowShown = computed(() => isOpen.value || isOpenForView.value);

  /** The header: closing what is open for the view only just ends that view. */
  function toggleFlow(): void {
    if (isOpenForView.value) isOpenForView.value = false;
    else isOpen.value = !isOpen.value;
  }

  /** Open for good (the share page's "Zur Zutat machen" shows a step). */
  function openFlow(): void {
    isOpen.value = true;
    isOpenForView.value = false;
  }

  return { stepCount, isFlowShown, toggleFlow, openFlow };
}
