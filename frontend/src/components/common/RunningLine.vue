<template>
  <p v-if="text" class="running-line" data-running-line>
    <span class="mdi mdi-play-circle-outline" />{{ text }}
  </p>
  <!-- Nothing runs: the place stays, so what is below does not move when the line comes -->
  <p v-else-if="keepsPlace" class="running-line" aria-hidden="true" data-running-place>&nbsp;</p>
</template>

<script setup lang="ts">
/**
 * "Läuft gerade: …" before a click that writes an automation or script (0.17.3, Fund 114): HA
 * reloads the flow then, which ends a run in progress. The running line of the version dialogs, in
 * the warn colour without a box of its own. A hint, never a lock.
 */
defineProps<{
  text: string | null;
  /** Keeps one empty line while nothing runs (dialogs keep their size). */
  keepsPlace?: boolean;
}>();
</script>

<style scoped>
.running-line {
  display: flex;
  gap: 6px;
  align-items: center;
  margin: 0;
  color: var(--warn);
  font-size: var(--font-size-12-5);
  line-height: 1.4;
}
</style>
