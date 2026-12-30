<template>
  <!-- Like a chip in the flow: the value is behind it ("Je nachdem", a formula), a click opens it -->
  <button type="button" class="fill-value-button" :class="{ 'fill-value-button--code': isCode }">
    <span class="mdi" :class="icon" />
    <span class="fill-value-button__text"><slot /></span>
  </button>
</template>

<script setup lang="ts">
defineProps<{
  icon: string;
  /** Its text is a formula: one line of code, cut at the end of the tile. */
  isCode?: boolean;
}>();
</script>

<style scoped>
.fill-value-button {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  padding: 2px 9px;
  border: 1px solid var(--line-strong);
  border-radius: 999px;
  background: var(--surface-2);
  color: var(--fg);
  font: inherit;
  font-size: var(--font-size-13);
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
}

.fill-value-button:hover {
  border-color: var(--accent);
}

.fill-value-button__text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.fill-value-button--code .fill-value-button__text {
  font-family: var(--font-mono);
  font-size: var(--font-size-12);
  font-weight: 500;
}
</style>
