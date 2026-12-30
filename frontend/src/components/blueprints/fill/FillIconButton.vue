<template>
  <!-- A small button at the end of a tile's value line: take away, a fixed value again, reset -->
  <button type="button" class="fill-icon-button" :aria-label="label" :title="label">
    <span class="mdi" :class="icon" />
  </button>
</template>

<script setup lang="ts">
defineProps<{ icon: string; label: string }>();
</script>

<style scoped>
.fill-icon-button {
  display: grid;
  place-items: center;
  flex: none;
  width: 22px;
  height: 22px;
  margin-left: auto;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: none;
  color: var(--muted);
  cursor: pointer;
}

.fill-icon-button:hover {
  background: var(--hover);
  color: var(--fg);
}
</style>
