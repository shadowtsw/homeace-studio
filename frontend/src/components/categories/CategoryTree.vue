<template>
  <nav class="category-tree" :aria-label="t('nav.categories')">
    <CategoryTreeShortcuts
      :selected="selected"
      :total-count="totalCount"
      :favorite-count="favoriteCount"
      :checkup-count="checkupCount"
      :blueprint-count="blueprintCount"
      :broken-blueprint-count="brokenBlueprintCount"
      @select="(path) => emit('select', path)"
    />

    <SegmentedControl
      class="category-tree__modes"
      :model-value="mode"
      :options="modeOptions"
      :label="t('areas.view')"
      is-fill
      @update:model-value="(value) => emit('update:mode', value)"
    />

    <!-- The area view brings its own tree. -->
    <slot v-if="mode === NAV_MODE.areas" name="areas" />

    <template v-else>
      <div class="category-tree__heading">
        <span class="category-tree__heading-text">{{ t("nav.categories") }}</span>
        <button
          v-if="hasOwnOrder"
          class="category-tree__add"
          type="button"
          :aria-label="t('nav.resetOrder')"
          :title="t('nav.resetOrder')"
          @click="emit('resetOrder')"
        >
          <span class="mdi mdi-sort-alphabetical-ascending" />
        </button>
        <button
          class="category-tree__add"
          type="button"
          :aria-label="t('nav.newFolder')"
          :title="t('nav.newFolder')"
          @click="emit('addFolder', null)"
        >
          <span class="mdi mdi-folder-plus-outline" />
        </button>
      </div>

      <!-- Hints above the folders, e.g. the tidy-up assistant. -->
      <slot name="notices" />

      <ul class="category-tree__list">
        <CategoryTreeNode
          v-for="node in tree"
          :key="node.path"
          :node="node"
          :depth="0"
          :selected="selected"
          :expanded-paths="expandedPaths"
          :colors="colors"
          :renaming-path="renamingPath"
          @reorder="(moved, target, isBefore) => emit('reorder', moved, target, isBefore)"
          @start-inline-rename="(path) => emit('startInlineRename', path)"
          @rename-inline="(path, name) => emit('renameInline', path, name)"
          @cancel-inline-rename="emit('cancelInlineRename')"
          @select="selectNode"
          @pick-color="(path) => emit('pickColor', path)"
          @toggle="toggleNode"
          @rename="(path) => emit('rename', path)"
          @add-folder="(path) => emit('addFolder', path)"
          @delete-folder="(path) => emit('deleteFolder', path)"
          @drop-entry="(path, entityId) => emit('dropEntry', path, entityId)"
          @drop-entity="(path, entityId) => emit('dropEntity', path, entityId)"
        />
      </ul>

      <CategoryTreeSpecial
        v-drop-zone="uncategorizedZone"
        icon="mdi-folder-off-outline"
        :label="t('nav.uncategorized')"
        :is-active="selected === CATEGORY_FILTER.uncategorized"
        :is-drop-over="isDropOverUncategorized"
        @click="emit('select', CATEGORY_FILTER.uncategorized)"
      >
        <MoveProgress v-if="outProgress" class="category-tree__count" :progress="outProgress" />
        <span v-else class="category-tree__count">{{ uncategorizedCount }}</span>
      </CategoryTreeSpecial>
    </template>
  </nav>
</template>

<script setup lang="ts">
import { computed, toRef } from "vue";
import { useI18n } from "vue-i18n";

import MoveProgress from "@/components/common/MoveProgress.vue";
import SegmentedControl from "@/components/common/SegmentedControl.vue";
import { vDropZone } from "@/composables/dragDrop/useDragSession";
import { useEntryDropTarget } from "@/composables/dragDrop/useEntryDropTarget";
import { useExpandedFolders } from "@/composables/useExpandedFolders";
import { CATEGORY_FILTER, NAV_MODE, type NavMode } from "@/constants/entries";
import { useMoveProgressStore } from "@/stores/moveProgressStore";
import type { SegmentedOption } from "@/types/segmented";
import type { CategoryNode } from "@/utils/categories/categoryTree";

import CategoryTreeNode from "./CategoryTreeNode.vue";
import CategoryTreeShortcuts from "./CategoryTreeShortcuts.vue";
import CategoryTreeSpecial from "./CategoryTreeSpecial.vue";

const props = defineProps<{
  tree: CategoryNode[];
  selected: string;
  totalCount: number;
  uncategorizedCount: number;
  favoriteCount: number;
  /** Findings of the check-up; null while not loaded yet. */
  checkupCount: number | null;
  /** Installed blueprints; null until they have loaded. */
  blueprintCount: number | null;
  /** Blueprints HA cannot load: the node says so with a red sign (dummy version 36). */
  brokenBlueprintCount: number;
  colors: Record<string, string>;
  /** Folders (HA categories) or areas; the special nodes on top stay in both. */
  mode: NavMode;
  /** The folder whose name is an input right now (double click). */
  renamingPath: string | null;
  /** The user sorted folders by hand; "A–Z" brings the default back. */
  hasOwnOrder: boolean;
}>();

const emit = defineEmits<{
  select: [path: string];
  rename: [path: string];
  startInlineRename: [path: string];
  renameInline: [path: string, name: string];
  cancelInlineRename: [];
  reorder: [moved: string, target: string, isBefore: boolean];
  resetOrder: [];
  /** `parent` null: a new top-level folder. */
  addFolder: [parent: string | null];
  deleteFolder: [path: string];
  pickColor: [path: string];
  /** `path` null: the entry was dropped on "Ohne Kategorie". */
  dropEntry: [path: string | null, entityId: string];
  /** A plain entity was dropped on a folder; `path` null: on "Ohne Kategorie". */
  dropEntity: [path: string | null, entityId: string];
  "update:mode": [mode: NavMode];
}>();

const { t } = useI18n();
const moves = useMoveProgressStore();
/** Rows on their way out of their folders: "done / total" here (0.17.0, F2). */
const outProgress = computed(() => moves.progressFor(null));
const modeOptions = computed<SegmentedOption<NavMode>[]>(() => [
  { value: NAV_MODE.folders, icon: "mdi-folder-outline", label: t("areas.viewFolders") },
  { value: NAV_MODE.areas, icon: "mdi-map-marker-outline", label: t("areas.viewAreas") },
]);
const { isDropOver: isDropOverUncategorized, zone: uncategorizedZone } = useEntryDropTarget({
  text: (count) => {
    const name = t("nav.uncategorized");
    return count > 1 ? t("drag.folderMany", { name, count }) : t("drag.folder", { name });
  },
  onEntryDropped: (entityId) => emit("dropEntry", null, entityId),
  onPlainEntityDropped: (entityId) => emit("dropEntity", null, entityId),
  folder: { path: () => null, name: () => t("nav.uncategorized") },
});

/** Which folders are open; a folder selected from elsewhere opens the tree down to it. */
const {
  expandedPaths,
  toggle: toggleNode,
  expand,
} = useExpandedFolders({
  selected: toRef(props, "selected"),
});

/** Selecting a folder also opens it, so its subfolders become visible. */
function selectNode(path: string): void {
  expand(path);
  emit("select", path);
}
</script>

<style scoped>
/*
 * One column that never grows past the navigation: a long folder name with its tools (shown on the
 * chosen folder) gets "…" instead of widening every row and cutting the numbers off (owner 28.11.).
 */
.category-tree {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 2px;
}

.category-tree__modes {
  margin: 12px 2px 0;
}

.category-tree__heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 16px 6px 6px;
  color: var(--faint);
  font-size: var(--font-size-11-5);
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.category-tree__add {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: none;
  color: var(--faint);
  cursor: pointer;
  font-size: var(--font-size-17);
}

.category-tree__add:hover {
  background: var(--line);
  color: var(--fg);
}

.category-tree__list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.category-tree__count {
  color: var(--faint);
  font-size: var(--font-size-12);
  font-weight: 400;
  font-variant-numeric: tabular-nums;
}

.category-tree__heading-text {
  flex: 1;
}
</style>
