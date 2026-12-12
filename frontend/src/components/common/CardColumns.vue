<template>
  <div class="card-columns" data-card-columns>
    <div class="card-columns__grid">
      <div class="card-columns__column" data-card-column="start"><slot name="start" /></div>
      <div class="card-columns__column" data-card-column="end"><slot name="end" /></div>
    </div>
  </div>
</template>

<script setup lang="ts">
/**
 * A page of cards (docs/ui/layout.md → Consistency, "Wide screens"): from 1100 px of content
 * (`WIDE_LAYOUT_FROM`) the `start` cards stand left and the `end` cards right; narrower, all of them
 * one below the other, `start` first, so the order on a narrow screen and a phone stays the same.
 * The page decides which card goes where; the gap between cards is the one of "Eigenschaften".
 */
defineSlots<{
  start?: () => unknown;
  end?: () => unknown;
}>();
</script>

<style scoped>
.card-columns {
  container: card-columns / inline-size;
  min-width: 0;
}

.card-columns__grid,
.card-columns__column {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-content: start;
  gap: 24px;
  min-width: 0;
}

/* A side with nothing in it (only Vue's comment of a `v-if`) takes no room and no gap. */
.card-columns__column:empty {
  display: none;
}

@container card-columns (min-width: 1100px) {
  .card-columns__grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    align-items: start;
  }
}
</style>
