<template>
  <!-- Dropped entities from the list land here like in a flow ("Einschalten" …), and its own steps
       move by dragging (0.17.0, Fund 14) -->
  <div
    v-drop-zone="drops.zone"
    class="slot-lane flow-stack"
    :class="{ 'slot-lane--drop': dropSign?.isOk }"
    :data-drop-section="add?.section"
    :data-slot-lane="slotKey"
  >
    <div
      v-if="add"
      ref="blocksEl"
      class="slot-lane__blocks flow-stack"
      :class="{ 'slot-lane__blocks--drop': drops.hoverKey.value === dropKey(add) }"
      :data-drop-key="dropKey(add)"
    >
      <FlowBlock
        v-for="block in blocks"
        :key="block.id"
        :block="block"
        :is-technical-details-visible="isTechnicalDetailsVisible"
      />
      <AddBlockButton :target="add" />
    </div>

    <ChipEditorPopover
      v-if="openEdit"
      :key="openEdit.key"
      :edit="openEdit.edit"
      :anchor="openEdit.anchor"
      :is-technical-details-visible="isTechnicalDetailsVisible"
      :used-ids="usedEntityIds"
      :area-id="null"
      @apply="(value, path) => apply({ value, path })"
      @apply-area="(areaPath, areaId) => applyArea({ areaPath, areaId })"
      @close="close"
    />

    <!-- Where a dragged step would go -->
    <FlowInsertLine :line="blockDrop.line.value" />
  </div>
</template>

<script setup lang="ts">
import { computed, inject, onBeforeUnmount, provide, ref } from "vue";
import { useI18n } from "vue-i18n";

import AddBlockButton from "@/components/flow/AddBlockButton.vue";
import ChipEditorPopover from "@/components/flow/ChipEditorPopover.vue";
import FlowBlock from "@/components/flow/FlowBlock.vue";
import FlowInsertLine from "@/components/flow/FlowInsertLine.vue";
import { RECIPE_MARKS, SLOT_STEPS } from "@/composables/blueprints/recipeMarks";
import {
  FLOW_EDITING,
  FLOW_EVENT_LINES,
  FLOW_FOLDS,
  FLOW_RUN_STATES,
} from "@/composables/flow/flowEditing";
import { useLaneFlow } from "@/composables/blueprints/useLaneFlow";
import { vDropZone } from "@/composables/dragDrop/useDragSession";
import { useFlowBlockDrop } from "@/composables/dragDrop/useFlowBlockDrop";
import { useFlowDrops } from "@/composables/dragDrop/useFlowDrops";
import { useFlowEntityDrop } from "@/composables/dragDrop/useFlowEntityDrop";
import { useBlockDescription } from "@/composables/flow/useBlockDescription";
import { useEventCheckLines } from "@/composables/flow/useEventCheckLines";
import { useFlowBranches } from "@/composables/flow/useFlowBranches";
import { useFlowFolds } from "@/composables/flow/useFlowFolds";
import { useFlowPopover } from "@/composables/flow/useFlowPopover";
import { useBlueprintFillStore } from "@/stores/blueprintFillStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { FlowChange } from "@/types/editor";
import { laneIdPrefix } from "@/utils/blueprints/slotSteps";
import { selfKindOf } from "@/utils/blueprints/slotTileDrop";
import { dropKey } from "@/utils/flow/dropTargets";
import { entityIdsInFlow } from "@/utils/flow/entityIdsInFlow";

/**
 * The own steps of one place of a blueprint (0.17 point 6, dummy A3/A4): the app's flow editor on
 * the steps of this place only. The blueprint's blocks around it stay as they are; a step added
 * here is the user's, saved as the place's value.
 */
const props = defineProps<{
  slotKey: string;
  isTechnicalDetailsVisible: boolean;
}>();

const { t } = useI18n();
const { laneId, ingredient, catalog, displayFlow, idFlow, blocks, add, blockId, setSteps } =
  useLaneFlow({
    slotKey: () => props.slotKey,
    slots: inject(SLOT_STEPS, null),
  });

function onChange(change: FlowChange): void {
  // First: it keeps the folds of a deleted step for "Rückgängig"
  setSteps(change);
  folds.follow(change);
}

// Folding and descriptions like in the flow (0.17.0, Funde 16/17), kept apart from the flow around
const folds = useFlowFolds({ flowId: laneId, idPrefix: laneIdPrefix(props.slotKey) });
const { describingId, startDescribing, describe, stopDescribing } = useBlockDescription({
  send: onChange,
});

const { openEdit, openMenu, blockMenus, closeAndEmit, close, apply, applyArea } = useFlowPopover({
  catalog,
  isTechnicalDetailsVisible: computed(() => props.isTechnicalDetailsVisible),
  onChange,
  onDescribe: startDescribing,
  onMoveTo: (options) => blockDrop.openMoveMenu(options),
  flow: idFlow,
});

const isEditable = ref(true);
const fillStore = useBlueprintFillStore();
/** The open entry (A4): put in as a step it would start itself, so its row refuses (Fund 21). */
const ownId = computed(() => fillStore.session?.entityId ?? "");
const entityDrop = useFlowEntityDrop({
  flow: displayFlow,
  selfId: ownId,
  selfWhy: () => t(`blueprints.fill.list.selfWhy.${selfKindOf(ownId.value)}`),
  isEditable,
  catalog,
  openMenu,
  emitChange: closeAndEmit,
  folds,
  // Steps of one kind only: an event's value cannot be checked in a "Dann" here (Fund 18)
  isLane: true,
  blockId,
});

// A click on a row of the list column puts the entity at the end, like dropping it there (Fund 21);
// a drop on the place's tile, or a click while the flow is folded, goes to the tile (Fund 36, 37)
const blocksEl = ref<HTMLElement | null>(null);
const lookups = useLookupsStore();
const forgetEnd = fillStore.registerSlotEnd(props.slotKey, (entityId) => {
  const entity = lookups.entities.find((item) => item.entityId === entityId);
  const list = blocksEl.value;
  if (!entity || !list || !add.value) return;
  entityDrop.appendTo({ entity, listKey: dropKey(add.value), list });
});
onBeforeUnmount(forgetEnd);
// Its own steps move within the place, by dragging or "Verschieben nach …" (0.17.0, Fund 14)
const blockDrop = useFlowBlockDrop({
  flow: displayFlow,
  isEditable,
  emitChange: closeAndEmit,
  openMenu,
  folds,
  sectionTitle: () => ingredient.value?.name ?? props.slotKey,
  blockId,
});
const drops = useFlowDrops({ entityDrop, blockDrop });
// Options and "Sonst" of its own "Auswählen" and "Wenn / Dann" steps, as in the flow (Fund 39)
const branches = useFlowBranches({ openMenu, emitChange: closeAndEmit });
const dropSign = computed(() => (add.value ? drops.signFor(add.value.section) : null));

const usedEntityIds = computed(() => (displayFlow.value ? entityIdsInFlow(displayFlow.value) : []));

// The steps are plain steps: no places of the recipe inside, always editable, no run shown
provide(RECIPE_MARKS, null);
provide(
  FLOW_RUN_STATES,
  computed(() => null),
);
provide(FLOW_EDITING, {
  isEditable,
  ...blockMenus,
  dropHoverKey: drops.hoverKey,
  dropOpenKeys: drops.openKeys,
  pressBlock: blockDrop.press,
  liftedId: blockDrop.liftedId,
  describingId,
  describe,
  stopDescribing,
  addBranch: branches.addBranch,
  openBranchMenu: branches.openBranchMenu,
});
provide(FLOW_FOLDS, folds);
provide(FLOW_EVENT_LINES, useEventCheckLines({ flow: displayFlow, isLane: true, blockId }));
</script>

<style scoped>
.slot-lane {
  gap: 8px;
}

.slot-lane__blocks {
  gap: 8px;
  border-radius: var(--radius-md);
}

/* While an entity is dragged: the lane lights up finely dashed, frame, tint and shadow under the pointer
   (as a flow's sections, shared numbers in styles/dropTarget.css) */
.slot-lane--drop > .slot-lane__blocks {
  outline: 1px dashed color-mix(in srgb, var(--section-color) var(--drop-fit-share), transparent);
  outline-offset: 4px;
}

.slot-lane--drop > .slot-lane__blocks--drop {
  outline: 2px solid var(--section-color);
  background: color-mix(in srgb, var(--section-color) var(--drop-here-tint), transparent);
  box-shadow: var(--drop-here-shadow);
}
</style>
