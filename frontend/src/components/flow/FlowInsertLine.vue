<template>
  <!-- Over everything, so no section or popover hides it; styles/base.css -->
  <Teleport to="body">
    <div
      v-if="line"
      class="flow-insert-line"
      aria-hidden="true"
      data-insert-line
      :style="{ left: `${line.left}px`, top: `${line.top}px`, width: `${line.width}px` }"
    />
  </Teleport>
</template>

<script setup lang="ts">
import type { InsertLine } from "@/utils/flow/insertPlace";

/** Where a dragged block would go: a line between two blocks (the flow, a place's own steps). */
defineProps<{ line: InsertLine | null }>();
</script>
