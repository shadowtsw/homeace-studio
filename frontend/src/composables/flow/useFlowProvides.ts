import { computed, inject, provide, type Ref } from "vue";

import {
  FLOW_EDITING,
  FLOW_EVENT_LINES,
  FLOW_FOLDS,
  FLOW_RUN_STATES,
  FLOW_TRIGGER_THINGS,
} from "@/composables/flow/flowEditing";
import type { useFlowBlockDrop } from "@/composables/dragDrop/useFlowBlockDrop";
import type { useFlowDrops } from "@/composables/dragDrop/useFlowDrops";
import type { DisplayFlow } from "@/types/editor";
import { triggerThingsOf } from "@/utils/flow/foldSummary";
import type { BlockRunState } from "@/utils/runs/runStates";

import type { useBlockDescription } from "./useBlockDescription";
import { useEventCheckLines } from "./useEventCheckLines";
import type { useFlowBranches } from "./useFlowBranches";
import type { FlowFolds } from "./useFlowFolds";
import type { useFlowPopover } from "./useFlowPopover";

type Popover = ReturnType<typeof useFlowPopover>;

type Options = {
  flow: Ref<DisplayFlow | null>;
  isEditable: Ref<boolean>;
  /** A run shown on the blocks; null or undefined for the plain flow. */
  runStates: Readonly<Ref<ReadonlyMap<string, BlockRunState> | null | undefined>>;
  folds: FlowFolds;
  popover: Pick<Popover, "blockMenus" | "openMenu" | "closeAndEmit">;
  drops: ReturnType<typeof useFlowDrops>;
  blockDrop: ReturnType<typeof useFlowBlockDrop>;
  description: ReturnType<typeof useBlockDescription>;
  branches: ReturnType<typeof useFlowBranches>;
};

/**
 * What every (nested) block of a flow needs from the flow around it: the editing hooks, the run, the
 * folds, the event check lines and what the triggers watch. Read by FlowBlock and its parts.
 */
export function provideFlowContext(options: Options): void {
  const { flow, isEditable, runStates, folds, popover, drops, blockDrop, description, branches } =
    options;

  // A flow view without a run of its own shows the one of the page around it: the blueprint's flow
  // of an entry made from one (`useBlueprintRun`, 0.17.3 Fund 55)
  const pageRunStates = inject(FLOW_RUN_STATES, null);
  provide(
    FLOW_RUN_STATES,
    computed(() => runStates.value ?? pageRunStates?.value ?? null),
  );
  provide(FLOW_EDITING, {
    isEditable,
    ...popover.blockMenus,
    dropHoverKey: drops.hoverKey,
    dropOpenKeys: drops.openKeys,
    pressBlock: blockDrop.press,
    liftedId: blockDrop.liftedId,
    describingId: description.describingId,
    describe: description.describe,
    stopDescribing: description.stopDescribing,
    addBranch: branches.addBranch,
    openBranchMenu: branches.openBranchMenu,
  });
  provide(FLOW_FOLDS, folds);
  // The line under an event trigger, its link to check one more value through the menu (Fund 29)
  provide(
    FLOW_EVENT_LINES,
    useEventCheckLines({ flow, openMenu: popover.openMenu, send: popover.closeAndEmit }),
  );
  provide(
    FLOW_TRIGGER_THINGS,
    computed(() => triggerThingsOf(flow.value?.triggers ?? [])),
  );
}
