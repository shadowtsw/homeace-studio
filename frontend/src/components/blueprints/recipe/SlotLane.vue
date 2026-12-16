<template>
  <!-- Dropped entities from the list land here like in a flow ("Einschalten" …), and its own steps
       move by dragging (0.17.0, Fund 14) -->
  <div
    v-drop-zone="drops.zone"
    class="slot-lane"
    :class="{ 'slot-lane--drop': dropSign?.isOk }"
    :data-drop-section="add?.section"
    data-slot-lane
  >
    <div
      v-if="add"
      ref="blocksEl"
      class="slot-lane__blocks"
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
    <Teleport to="body">
      <div
        v-if="blockDrop.line.value"
        class="flow-insert-line"
        aria-hidden="true"
        data-insert-line
        :style="{
          left: `${blockDrop.line.value.left}px`,
          top: `${blockDrop.line.value.top}px`,
          width: `${blockDrop.line.value.width}px`,
        }"
      />
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { computed, inject, onBeforeUnmount, provide, ref } from "vue";
import { useI18n } from "vue-i18n";

import AddBlockButton from "@/components/flow/AddBlockButton.vue";
import ChipEditorPopover from "@/components/flow/ChipEditorPopover.vue";
import FlowBlock from "@/components/flow/FlowBlock.vue";
import {
  FLOW_EDITING,
  FLOW_EVENT_LINES,
  FLOW_FOLDS,
  FLOW_RUN_STATES,
} from "@/components/flow/flowEditing";
import { useFlowDisplayOptions } from "@/composables/blueprints/useRecipeFlow";
import { vDropZone } from "@/composables/dragDrop/useDragSession";
import { useFlowBlockDrop } from "@/composables/dragDrop/useFlowBlockDrop";
import { useFlowDrops } from "@/composables/dragDrop/useFlowDrops";
import { useFlowEntityDrop } from "@/composables/dragDrop/useFlowEntityDrop";
import { useBlockDescription } from "@/composables/flow/useBlockDescription";
import { useEventCheckLines } from "@/composables/flow/useEventCheckLines";
import { useFlowFolds } from "@/composables/flow/useFlowFolds";
import { useFlowPopover } from "@/composables/flow/useFlowPopover";
import { useBlueprintFillStore } from "@/stores/blueprintFillStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { DisplayFlow, FlowChange } from "@/types/editor";
import { applyStepChange, laneBlocks, laneConfig, slotListKey } from "@/utils/blueprints/slotSteps";
import { selfKindOf } from "@/utils/blueprints/slotTileDrop";
import { dropKey } from "@/utils/flow/dropTargets";
import { entityIdsInFlow } from "@/utils/flow/entityIdsInFlow";
import { deviceDomainsIn, toDisplayFlow } from "@/utils/flow/toDisplayFlow";

import { RECIPE_MARKS, SLOT_STEPS } from "./recipeMarks";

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
const slots = inject(SLOT_STEPS, null);

const ingredient = computed(() => slots?.ingredientOf(props.slotKey) ?? null);
const listKey = computed(() => (ingredient.value ? slotListKey(ingredient.value) : null));
const value = computed(() => slots?.valueOf(props.slotKey));
// Steps taken over from an automation may be device blocks: their words come from HA
const { catalog, options } = useFlowDisplayOptions({
  domainsOf: () => (listKey.value ? deviceDomainsIn(laneConfig(listKey.value, value.value)) : []),
});

const displayFlow = computed<DisplayFlow | null>(() => {
  if (!listKey.value) return null;
  const { entityNames, ...rest } = options.value;
  return toDisplayFlow({
    ...rest,
    flow: {
      entityId: "",
      kind: "automation",
      config: laneConfig(listKey.value, value.value),
      entityNames,
      isEditable: true,
    },
  });
});

const blocks = computed(() =>
  displayFlow.value && listKey.value
    ? laneBlocks(displayFlow.value[listKey.value], props.slotKey)
    : [],
);
const add = computed(() =>
  displayFlow.value && listKey.value ? displayFlow.value.add[listKey.value] : null,
);

function onChange(change: FlowChange): void {
  if (!slots || !listKey.value) return;
  folds.follow(change);
  slots.set(props.slotKey, applyStepChange({ listKey: listKey.value, value: value.value, change }));
}

// Folding and descriptions like in the flow (0.17.0, Funde 16/17), kept apart from the flow around
const parentFolds = inject(FLOW_FOLDS, null);
const folds = useFlowFolds({
  flowId: computed(() => `${parentFolds?.flowId.value ?? "lane"}#${props.slotKey}`),
  flow: displayFlow,
});
const { describingId, startDescribing, describe, stopDescribing } = useBlockDescription({
  send: onChange,
});

const {
  openEdit,
  openEditor,
  openMenu,
  openAddMenu,
  openBlockMenu,
  openTypePicker,
  closeAndEmit,
  close,
  apply,
  applyArea,
} = useFlowPopover({
  catalog,
  isTechnicalDetailsVisible: computed(() => props.isTechnicalDetailsVisible),
  onChange,
  onDescribe: startDescribing,
  onMoveTo: (options) => blockDrop.openMoveMenu(options),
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
  // The lane's blocks carry the place's key on the page (`laneBlocks`)
  blockId: (id) => `slot:${props.slotKey}:${id}`,
});

// A click on a row of the list column puts the entity at the end, like dropping it there (Fund 21);
// so does letting go on the place's tile, its menu then at the tile (Fund 26)
const blocksEl = ref<HTMLElement | null>(null);
const lookups = useLookupsStore();
const forgetEnd = fillStore.registerSlotEnd(props.slotKey, (entityId, anchor) => {
  const entity = lookups.entities.find((item) => item.entityId === entityId);
  const list = blocksEl.value;
  if (!entity || !list || !add.value) return;
  entityDrop.appendTo({ entity, listKey: dropKey(add.value), list, anchor });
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
});
const drops = useFlowDrops({ entityDrop, blockDrop });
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
  openEditor,
  openAddMenu,
  openBlockMenu,
  openTypePicker,
  dropHoverKey: drops.hoverKey,
  dropOpenKeys: drops.openKeys,
  pressBlock: blockDrop.press,
  liftedId: blockDrop.liftedId,
  describingId,
  describe,
  stopDescribing,
});
provide(FLOW_FOLDS, folds);
provide(FLOW_EVENT_LINES, useEventCheckLines({ flow: displayFlow, isLane: true }));
</script>

<style scoped>
.slot-lane {
  display: grid;
  gap: 8px;
}

.slot-lane__blocks {
  display: grid;
  gap: 8px;
  border-radius: 10px;
}

/* While an entity is dragged: the lane lights up, solid under the pointer (as a flow's sections) */
.slot-lane--drop > .slot-lane__blocks {
  outline: 2px dashed var(--section-color);
  outline-offset: 4px;
  background: color-mix(in srgb, var(--section-soft) 60%, transparent);
}

.slot-lane--drop > .slot-lane__blocks--drop {
  outline-style: solid;
  background: var(--section-soft);
}
</style>
