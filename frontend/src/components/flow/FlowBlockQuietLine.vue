<template>
  <!-- A line of its own: what HA takes anyway, quiet until it is changed (owner 01.12.), and what
       shows also where the flow is only read: a trigger's ID (0.17.0, G2), and a formula that says
       whether the block is active (0.17.0, G3) -->
  <div v-if="chips.length > 0" class="flow-block__defaults">
    <FlowBlockChip
      v-for="(chip, index) in chips"
      :key="chip.edit?.path.join('.') ?? index"
      kind="default"
      :text="chip.text"
      :label="chip.label"
      :is-editable="canOpen(chip)"
      :path="chip.edit?.path.join('.')"
      :formula-look="chip.formulaLook"
      @open="(event) => canOpen(chip) && emit('open', chip, event)"
    />
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";

import type { BlockChip, DisplayBlock } from "@/types/editor";
import { quietChipsOf } from "@/utils/flow/quietChips";

import FlowBlockChip from "./FlowBlockChip.vue";

const props = defineProps<{
  block: DisplayBlock;
  /** The flow can be changed: the fields at HA's default show, and the chips open their editor. */
  isEditable: boolean;
}>();

const emit = defineEmits<{
  open: [chip: BlockChip, event: MouseEvent];
}>();

/** Fields at HA's default only matter to someone who can change them; the others always do. */
const chips = computed(() => [
  ...(props.isEditable ? props.block.defaults : []),
  ...quietChipsOf(props.block),
]);

/** An ID that is an ingredient of a blueprint is set where the blueprint is used, not here. */
const canOpen = (chip: BlockChip): boolean => props.isEditable && Boolean(chip.edit) && !chip.input;
</script>

<style scoped>
.flow-block__defaults {
  display: flex;
  flex: 0 0 100%;
  flex-wrap: wrap;
  gap: 2px 4px;
  /* The text starts below the title, not the padding of the first chip. */
  margin: -2px 0 0 -7px;
}
</style>
