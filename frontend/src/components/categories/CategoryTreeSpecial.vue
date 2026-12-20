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
  height: 32px;
  padding: 0 8px;
  border-radius: var(--radius-sm);
  color: var(--muted);
  cursor: pointer;
}

.category-tree__special :deep(.mdi) {
  color: var(--faint);
  font-size: 17px;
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

/* From the start of a drag (0.17.0): every fitting place lights up dashed, the one under the pointer
   turns solid (--drop), places that do not fit step back. `data-drop` comes from v-drop-zone. */
.category-tree__special[data-drop="ok"],
.category-tree__special[data-drop="ok"]:hover {
  outline: 1px dashed var(--accent);
  outline-offset: -2px;
  background: color-mix(in srgb, var(--accent-soft) 50%, transparent);
}

.category-tree__special[data-drop="no"] {
  opacity: 0.35;
}

.category-tree__special--drop,
.category-tree__special--drop:hover {
  outline: none;
  background: var(--accent-soft);
  box-shadow: inset 0 0 0 2px var(--accent);
}
</style>
