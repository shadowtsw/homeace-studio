<template>
  <p v-if="text" class="helper-value-reaction">
    <span class="mdi mdi-information-outline" aria-hidden="true" />
    <span>{{ text }}</span>
  </p>
</template>

<script setup lang="ts">
/** The grey line above the buttons: who reacts to a new value. */
defineProps<{ text: string | null }>();
</script>

<style scoped>
.helper-value-reaction {
  display: flex;
  grid-column: 1 / -1;
  align-items: flex-start;
  gap: 8px;
  margin: 0;
  color: var(--muted);
  font-size: var(--font-size-13);
  line-height: 1.45;
  overflow-wrap: anywhere;
}
</style>
