<template>
  <span class="category-tree-node__actions">
    <button
      class="category-tree-node__action"
      type="button"
      :aria-label="t('nav.newSubfolder', { name: node.name })"
      :title="t('nav.newSubfolder', { name: node.name })"
      @click.stop="emit('addFolder', node.path)"
    >
      <span class="mdi mdi-folder-plus-outline" />
    </button>
    <button
      class="category-tree-node__action"
      type="button"
      :aria-label="t('nav.color', { name: node.name })"
      :title="t('nav.color', { name: node.name })"
      @click.stop="emit('pickColor', node.path)"
    >
      <span class="mdi mdi-palette-outline" />
    </button>
    <button
      class="category-tree-node__action"
      type="button"
      :aria-label="t('nav.rename', { name: node.name })"
      :title="t('nav.rename', { name: node.name })"
      @click.stop="emit('rename', node.path)"
    >
      <span class="mdi mdi-pencil-outline" />
    </button>
    <button
      v-if="canDelete"
      class="category-tree-node__action"
      type="button"
      :aria-label="t('nav.deleteFolder', { name: node.name })"
      :title="t('nav.deleteFolder', { name: node.name })"
      @click.stop="emit('deleteFolder', node.path)"
    >
      <span class="mdi mdi-delete-outline" />
    </button>
    <RowMenuButton
      :ctx-key="contextKey({ kind: CONTEXT_KIND.folder, id: node.path })"
      :name="node.name"
      is-plain
    />
  </span>
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";

import RowMenuButton from "@/components/common/RowMenuButton.vue";
import type { CategoryNode } from "@/utils/categories/categoryTree";
import { CONTEXT_KIND, contextKey } from "@/utils/contextMenu";

/** The tools of a folder row: new subfolder, color, rename, delete, "⋮". */
defineProps<{
  node: CategoryNode;
  /** Only a user's empty folder can be deleted (`canDeleteFolder`). */
  canDelete: boolean;
}>();

const emit = defineEmits<{
  addFolder: [parent: string];
  pickColor: [path: string];
  rename: [path: string];
  deleteFolder: [path: string];
}>();

const { t } = useI18n();
</script>

<style scoped>
.category-tree-node__action {
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border: 0;
  border-radius: 5px;
  background: none;
  color: var(--faint);
  cursor: pointer;
  font-size: var(--font-size-17);
}

.category-tree-node__action:hover {
  background: var(--line);
  color: var(--fg);
}

/* The actions replace the count on hover; on touch the row keeps the count and "⋮" only. */
.category-tree-node__actions {
  display: none;
  gap: 1px;
}

/* Shown on hover, and always on the selected folder, so they can be found. */
.category-tree-node:hover .category-tree-node__actions,
.category-tree-node:focus-within .category-tree-node__actions,
.category-tree-node--active .category-tree-node__actions {
  display: flex;
}

.category-tree-node__actions .row-menu-button {
  width: 22px;
  height: 22px;
  font-size: var(--font-size-15);
}

.category-tree-node__actions .category-tree-node__action {
  color: var(--muted);
}

.category-tree-node__actions .category-tree-node__action:hover,
.category-tree-node__actions .category-tree-node__action:focus-visible {
  background: var(--accent-soft);
  color: var(--accent);
}

@media (hover: none) {
  .category-tree-node__actions {
    display: flex;
  }

  /* Subfolder, color, rename and delete live in the "⋮" menu, so the name stays readable. */
  .category-tree-node__actions .category-tree-node__action {
    display: none;
  }
}

@media (pointer: coarse) {
  .category-tree-node__actions .row-menu-button {
    width: 32px;
    height: 32px;
  }
}
</style>
