<template>
  <!-- Under a row of "Name in der Datei weicht ab": why it is still there, and whether it runs -->
  <span v-if="outcome" class="name-notes" data-outcome>{{ outcome }}</span>
  <span v-if="running" class="name-notes name-notes--running" data-checkup-running>
    <span class="mdi mdi-play-circle-outline" />{{ running }}
  </span>
</template>

<script setup lang="ts">
/**
 * The lines a row of the card "Name in der Datei weicht ab" adds (0.17.3, questions 4b and 6): why it
 * is still on the card after a run, and "Läuft gerade: …" before the click, in the running line's
 * warn colour. A hint, never a lock.
 */
defineProps<{
  outcome: string | null;
  running: string | null;
}>();
</script>

<style scoped>
.name-notes {
  color: var(--muted);
  font-size: var(--font-size-12-5);
}

.name-notes--running {
  display: flex;
  gap: 6px;
  align-items: center;
  color: var(--warn);
}
</style>
