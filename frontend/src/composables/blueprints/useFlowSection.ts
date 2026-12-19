import { computed, watch, type Ref } from "vue";

import { useFlowFoldsStore } from "@/stores/flowFoldsStore";
import type { DisplayFlow } from "@/types/editor";
import { countBlocks } from "@/utils/blueprints/recipeFlow";
import { blocksAround } from "@/utils/flow/foldState";
import { topBlocksOf } from "@/utils/flow/topBlocks";

/** A flow of up to this many steps starts open while filling in. */
const OPEN_FLOW_UP_TO = 40;

type UseFlowSectionOptions = {
  /** The flow's key, as its folded blocks are kept under. */
  flowId: () => string;
  flow: Readonly<Ref<DisplayFlow | null>>;
  /** The step the page points at (the marked place), or null. */
  pointedAt: Readonly<Ref<string | null>>;
};

/**
 * The section "Ablauf · n Schritte" under the tiles of a page that fills in a blueprint (0.17.0,
 * Fund 25 question 1), and the way to a step in it. A large flow starts folded. "Zur Stelle" opens
 * the section and the folded blocks around the step; both stay open when another tile or none is
 * marked, until the user folds them or leaves the page (0.17.1, Fund 46). Nothing of it is kept.
 */
export function useFlowSection({ flowId, flow, pointedAt }: UseFlowSectionOptions) {
  const store = useFlowFoldsStore();
  const stepCount = computed(() => (flow.value ? countBlocks(flow.value) : 0));
  const isFlowShown = computed(
    () => store.isSectionOpen(flowId()) ?? stepCount.value <= OPEN_FLOW_UP_TO,
  );
  const setOpen = (isOpen: boolean): void => store.setSectionOpen({ flowId: flowId(), isOpen });

  // Decided once per page: a flow that grows over the limit meanwhile does not fold by itself
  watch(flowId, () => setOpen(isFlowShown.value), { immediate: true });

  /** Opens what hides a step: the section, and the folded blocks around it for the view. */
  function openAround(blockId: string): void {
    setOpen(true);
    const places = blocksAround({ blocks: topBlocksOf(flow.value), id: blockId });
    store.openForView({ flowId: flowId(), places });
  }

  // At once, so the page can scroll to the place as soon as it has set it
  watch(
    pointedAt,
    (block) => {
      if (block !== null) openAround(block);
    },
    { flush: "sync", immediate: true },
  );

  const toggleFlow = (): void => setOpen(!isFlowShown.value);

  return { stepCount, isFlowShown, toggleFlow, openAround };
}
