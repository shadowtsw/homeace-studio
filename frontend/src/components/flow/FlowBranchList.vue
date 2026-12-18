<template>
  <!-- No element of its own: the blocks stand right in the branch, or in a list of an option -->
  <div v-if="list.heading" class="flow-branch-list__label">{{ list.heading }}</div>
  <FlowBlock
    v-for="child in list.blocks"
    :key="child.id"
    :block="child"
    :is-technical-details-visible="isTechnicalDetailsVisible"
  />
  <p
    v-if="list.note"
    class="flow-block__hint"
    :class="{ 'flow-block__hint--never': list.note.isBlocking }"
    :data-branch-always="list.note.isAlways ? '' : undefined"
  >
    {{ list.note.text }}
  </p>
  <div v-if="list.targets.length > 0" class="flow-block__adds">
    <AddBlockButton v-for="target in list.targets" :key="dropKey(target)" :target="target" />
  </div>
</template>

<script setup lang="ts">
import type { AddTarget, DisplayBlock } from "@/types/editor";
import { dropKey } from "@/utils/flow/dropTargets";

import AddBlockButton from "./AddBlockButton.vue";
import FlowBlock from "./FlowBlock.vue";

/** One list of a branch, as `FlowBlockBranches` lays it out. */
export type BranchList = {
  key: string;
  /** "Bedingungen" / "Aktionen" over a list of an option; none for a branch with one list. */
  heading: string | null;
  targets: AddTarget[];
  blocks: DisplayBlock[];
  /** Said in an empty list: HA takes it as met (`isAlways`), or it is empty and read-only. */
  note: { text: string; isBlocking: boolean; isAlways: boolean } | null;
};

/** The blocks of one list of a branch, what its emptiness means, and its "+ …" buttons. */
defineProps<{ list: BranchList; isTechnicalDetailsVisible: boolean }>();
</script>

<style scoped>
.flow-branch-list__label {
  color: var(--muted);
  font-size: 12px;
  font-weight: 600;
}

.flow-block__hint {
  margin: 0;
  color: var(--muted);
  font-size: 12.5px;
}

/* Something after it never runs */
.flow-block__hint--never {
  color: var(--warn);
}

.flow-block__adds {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
</style>
