<template>
  <li>
    <CategoryTreeRow
      :node="node"
      :depth="depth"
      :selected="selected"
      :is-expanded="isExpanded"
      :colors="colors"
      :renaming-path="renamingPath"
      @reorder="(moved, target, isBefore) => emit('reorder', moved, target, isBefore)"
      @start-inline-rename="(path) => emit('startInlineRename', path)"
      @rename-inline="(path, name) => emit('renameInline', path, name)"
      @cancel-inline-rename="emit('cancelInlineRename')"
      @select="(path) => emit('select', path)"
      @pick-color="(path) => emit('pickColor', path)"
      @toggle="(path) => emit('toggle', path)"
      @rename="(path) => emit('rename', path)"
      @add-folder="(path) => emit('addFolder', path)"
      @delete-folder="(path) => emit('deleteFolder', path)"
      @drop-entry="(path, entityId) => emit('dropEntry', path, entityId)"
      @drop-entity="(path, entityId) => emit('dropEntity', path, entityId)"
    />

    <ul v-if="hasChildren && isExpanded" class="category-tree-node__children">
      <CategoryTreeNode
        v-for="child in node.children"
        :key="child.path"
        :node="child"
        :depth="depth + 1"
        :selected="selected"
        :expanded-paths="expandedPaths"
        :colors="colors"
        :renaming-path="renamingPath"
        @reorder="(moved, target, isBefore) => emit('reorder', moved, target, isBefore)"
        @start-inline-rename="(path) => emit('startInlineRename', path)"
        @rename-inline="(path, name) => emit('renameInline', path, name)"
        @cancel-inline-rename="emit('cancelInlineRename')"
        @select="(path) => emit('select', path)"
        @pick-color="(path) => emit('pickColor', path)"
        @toggle="(path) => emit('toggle', path)"
        @rename="(path) => emit('rename', path)"
        @add-folder="(path) => emit('addFolder', path)"
        @delete-folder="(path) => emit('deleteFolder', path)"
        @drop-entry="(path, entityId) => emit('dropEntry', path, entityId)"
        @drop-entity="(path, entityId) => emit('dropEntity', path, entityId)"
      />
    </ul>
  </li>
</template>

<script setup lang="ts">
import { computed } from "vue";

import type { CategoryNode } from "@/utils/categories/categoryTree";

import CategoryTreeRow from "./CategoryTreeRow.vue";

/** One folder of the navigation with its subfolders below it (the row itself: CategoryTreeRow). */
const props = defineProps<{
  node: CategoryNode;
  depth: number;
  selected: string;
  expandedPaths: ReadonlySet<string>;
  /** Folder path to "#rrggbb" (own colors, overlay). */
  colors: Record<string, string>;
  /** The folder whose name is an input right now (double click). */
  renamingPath: string | null;
}>();

const emit = defineEmits<{
  select: [path: string];
  toggle: [path: string];
  rename: [path: string];
  startInlineRename: [path: string];
  renameInline: [path: string, name: string];
  cancelInlineRename: [];
  addFolder: [parent: string];
  deleteFolder: [path: string];
  pickColor: [path: string];
  dropEntry: [path: string, entityId: string];
  /** A plain entity (light, sensor …) was dropped here. */
  dropEntity: [path: string, entityId: string];
  /** A folder was dropped before or after this one (same parent). */
  reorder: [moved: string, target: string, isBefore: boolean];
}>();

const hasChildren = computed(() => props.node.children.length > 0);
const isExpanded = computed(() => props.expandedPaths.has(props.node.path));
</script>

<style scoped>
.category-tree-node__children {
  margin: 0;
  padding: 0;
  list-style: none;
}
</style>
