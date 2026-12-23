<template>
  <HeadSymbol
    class="blueprint-head-symbol"
    :fallback="blueprintIconOf(row)"
    :tone="isUnusable(row) ? 'blueprint-head-symbol--broken' : 'kind-blueprint'"
    data-blueprint-symbol
  />
</template>

<script setup lang="ts">
import HeadSymbol from "@/components/common/HeadSymbol.vue";
import type { BlueprintListRow } from "@/services/blueprintsService";
import { blueprintIconOf, isUnusable } from "@/utils/blueprints/blueprintList";

/**
 * The symbol in the head of a blueprint: what it makes, in the blueprint colour, as its row in the
 * list shows it; one HA cannot load is red there and here.
 */
defineProps<{ row: BlueprintListRow }>();
</script>

<style scoped>
/* The same step from symbol to title as in the head of an entry (the head's gap is 10 px) */
.blueprint-head-symbol {
  margin-right: 4px;
}

.blueprint-head-symbol--broken {
  background: var(--err-soft);
  color: var(--err);
}
</style>
