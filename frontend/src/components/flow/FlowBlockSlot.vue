<template>
  <!-- Filling in or changing values (0.17 point 6): the place holds the own steps, editable -->
  <div
    v-if="marks?.slotLane"
    class="flow-block flow-block--slot flow-block--lane flow-stack"
    :class="placeClass(block.slot ?? '')"
    :data-block-id="block.id"
    :data-input="block.slot"
  >
    <button
      type="button"
      class="flow-block__slot-head"
      @click="marks.pick({ key: block.slot ?? '', blockId: block.id })"
    >
      <span class="mdi mdi-playlist-plus" />
      <span>{{ t("blueprints.flow.slot", { name: block.title }) }}</span>
      <b v-if="marks.valueText?.(block.slot ?? '')">{{ marks.valueText(block.slot ?? "") }}</b>
    </button>
    <component
      :is="marks.slotLane"
      :slot-key="block.slot"
      :is-technical-details-visible="isTechnicalDetailsVisible"
    />
  </div>
  <!-- An own blueprint's place for own steps: the block names it, its menu changes it (0.17-Fund 15) -->
  <div
    v-else-if="editing?.isEditable.value"
    class="flow-block flow-block--slot flow-block--slot-own"
    :class="[placeClass(block.slot ?? ''), { 'flow-block--lifted': isLifted }]"
    :data-block-id="block.id"
    :data-input="block.slot"
    @pointerdown="pressSlot"
  >
    <button
      type="button"
      class="flow-block__slot-head"
      @click="marks?.pick({ key: block.slot ?? '', blockId: block.id })"
    >
      <span class="mdi mdi-playlist-plus" />
      <span>{{ t("blueprints.flow.slot", { name: block.title }) }}</span>
    </button>
    <FlowBlockButtons :block="block" @menu="openMenu" />
  </div>
  <!-- A blueprint's place for own steps (0.17): one block that names it -->
  <button
    v-else
    type="button"
    class="flow-block flow-block--slot"
    :class="placeClass(block.slot ?? '')"
    :data-block-id="block.id"
    :data-input="block.slot"
    @click="marks?.pick({ key: block.slot ?? '', blockId: block.id })"
  >
    <span class="mdi mdi-playlist-plus" />
    <span>{{ t("blueprints.flow.slot", { name: block.title }) }}</span>
    <b v-if="marks?.valueText?.(block.slot ?? '')">{{ marks?.valueText?.(block.slot ?? "") }}</b>
  </button>
</template>

<script setup lang="ts">
import { computed, inject } from "vue";
import { useI18n } from "vue-i18n";

import { RECIPE_MARKS } from "@/composables/blueprints/recipeMarks";
import { FLOW_EDITING } from "@/composables/flow/flowEditing";
import { useBlockChips } from "@/composables/flow/useBlockChips";
import type { DisplayBlock } from "@/types/editor";

import FlowBlockButtons from "./FlowBlockButtons.vue";

const props = defineProps<{
  /** A block that is a place for own steps of a blueprint (`block.slot` is its key). */
  block: DisplayBlock;
  isTechnicalDetailsVisible: boolean;
}>();

const { t } = useI18n();
const editing = inject(FLOW_EDITING, null);
const marks = inject(RECIPE_MARKS, null);
const { placeClass } = useBlockChips(() => props.block);

const isLifted = computed(() => editing?.liftedId?.value === props.block.id);

function pressSlot(event: PointerEvent): void {
  if (!editing?.isEditable.value) return;
  const name = t("blueprints.flow.slot", { name: props.block.title });
  editing.pressBlock?.({ event, block: props.block, name });
}

function openMenu(event: MouseEvent): void {
  editing?.openBlockMenu({ block: props.block, anchor: event.currentTarget as HTMLElement });
}
</script>

<style scoped>
/* `.flow-block` in front: the parent styles the same element and its styles load after these */
.flow-block.flow-block--slot {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  border-style: dashed;
  border-width: 1.5px;
  color: var(--muted);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.flow-block--slot:hover {
  background: var(--hover);
}

.flow-block--slot b {
  color: var(--fg);
}

.flow-block--slot.flow-place--marked,
.flow-block--slot.flow-place--marked:hover {
  border-color: var(--accent);
  background: var(--accent-soft);
}

/* An own blueprint's place: the head marks it, the menu beside it changes it (0.17-Fund 15) */
.flow-block.flow-block--slot-own {
  cursor: default;
}

.flow-block--slot-own > .flow-block__slot-head {
  flex: 1;
  min-width: 0;
}

/* A place with its own steps (0.17 point 6): a dashed frame around the lane, not a button */
.flow-block.flow-block--lane {
  display: grid;
  align-items: stretch;
  gap: 8px;
  cursor: default;
}

.flow-block--lane:hover {
  background: none;
}

.flow-block--lane.flow-place--marked:hover {
  background: var(--accent-soft);
}

.flow-block__slot-head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.flow-block__slot-head b {
  color: var(--fg);
}
</style>
