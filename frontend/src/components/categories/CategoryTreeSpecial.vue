<template>
  <div
    class="category-tree__special"
    :class="{
      'category-tree__special--active': isActive,
      'category-tree__special--drop': isDropOver,
    }"
  >
    <span class="mdi" :class="icon" />
    <span>{{ label }}</span>
    <slot />
  </div>
</template>

<script setup lang="ts">
/**
 * One of the special nodes of the navigation (all, favorites, blueprints, check-up, uncategorized):
 * symbol, name, and what the slot puts after it (a count, a badge). A click, a `data-nav` and the
 * drop zone directive come from the parent and land on the root.
 */
defineProps<{
  /** The mdi class of its symbol, e.g. "mdi-apps". */
  icon: string;
  label: string;
  /** It is the chosen node. */
  isActive: boolean;
  /** Something that fits is dragged over it right now. */
  isDropOver?: boolean;
}>();
</script>

<style scoped>
.category-tree__special {
  display: flex;
  align-items: center;
  gap: 9px;
  height: 30px;
  padding: 0 8px;
  border-radius: var(--radius-sm);
  color: var(--muted);
  cursor: pointer;
}

/* Same height as a folder row (30 px; the 2 px of air come from the grid gap), 38 px on touch */
@media (pointer: coarse) {
  .category-tree__special {
    height: 38px;
  }
}

.category-tree__special :deep(.mdi) {
  color: var(--faint);
  font-size: var(--font-size-17);
}

.category-tree__special > span:nth-child(2) {
  flex: 1;
}

.category-tree__special:hover {
  background: var(--hover);
}

.category-tree__special--active,
.category-tree__special--active:hover {
  background: var(--surface);
  color: var(--fg);
  font-weight: 600;
  box-shadow: inset 0 0 0 1px var(--line-strong);
}

/* From the start of a drag (0.17.0): every fitting place lights up finely dashed, only the one under the
   pointer gets frame, tint and shadow (--drop, shared numbers in styles/dropTarget.css), places that do not
   fit step back. `data-drop` comes from v-drop-zone. */
.category-tree__special[data-drop="ok"],
.category-tree__special[data-drop="ok"]:hover {
  outline: 1px dashed color-mix(in srgb, var(--accent) var(--drop-fit-share), transparent);
  outline-offset: -2px;
}

.category-tree__special[data-drop="no"] {
  opacity: 0.35;
}

.category-tree__special--drop[data-drop],
.category-tree__special--drop[data-drop]:hover {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
  background: color-mix(in srgb, var(--accent) var(--drop-here-tint), transparent);
  box-shadow: var(--drop-here-shadow);
}
</style>
