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
import type { BranchList } from "@/types/flowBranches";
import { dropKey } from "@/utils/flow/dropTargets";

import AddBlockButton from "./AddBlockButton.vue";
import FlowBlock from "./FlowBlock.vue";

/** The blocks of one list of a branch, what its emptiness means, and its "+ …" buttons. */
defineProps<{ list: BranchList; isTechnicalDetailsVisible: boolean }>();
</script>

<style scoped>
.flow-branch-list__label {
  color: var(--muted);
  font-size: var(--font-size-12);
  font-weight: 600;
}

/* Something after it never runs; the look of every hint is `.flow-block__hint` in base.css */
.flow-block__hint--never {
  color: var(--warn);
}

.flow-block__adds {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
</style>
