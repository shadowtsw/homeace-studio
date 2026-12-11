<template>
  <div
    class="folder-tree-panel"
    role="dialog"
    :aria-label="t('folderPicker.title')"
    @keydown.escape.stop="emit('close')"
  >
    <div class="folder-tree-panel__head">
      <input
        ref="search"
        v-model="query"
        class="field-input"
        type="search"
        :placeholder="t('folderPicker.search')"
        :aria-label="t('folderPicker.search')"
        data-folder-search
        @keydown.enter.prevent="takeOnlyNew"
      />
      <PopoverClose @close="emit('close')" />
    </div>
    <ul class="folder-tree-panel__tree" data-own-scroll>
      <template v-for="row in rows" :key="row.node.path">
        <li class="folder-tree-panel__row" :style="{ paddingLeft: `${row.depth * 16}px` }">
          <button
            v-if="row.node.children.length > 0 && query === ''"
            class="folder-tree-panel__toggle"
            type="button"
            :aria-label="
              expanded.has(row.node.path) ? t('folderPicker.collapse') : t('folderPicker.expand')
            "
            @click="toggleNode(row.node.path)"
          >
            <span
              class="mdi"
              :class="expanded.has(row.node.path) ? 'mdi-chevron-down' : 'mdi-chevron-right'"
            />
          </button>
          <span v-else class="folder-tree-panel__spacer" />
          <button
            class="folder-tree-panel__folder"
            :class="{ 'folder-tree-panel__folder--current': row.node.path === current }"
            type="button"
            :data-folder-row="row.node.path"
            @click="emit('pick', row.node.path)"
          >
            <span class="mdi mdi-folder-outline" />
            <span>{{ query ? row.node.path : row.node.name }}</span>
          </button>
          <button
            class="folder-tree-panel__add"
            type="button"
            :aria-label="t('nav.newSubfolder', { name: row.node.name })"
            :title="t('nav.newSubfolder', { name: row.node.name })"
            :data-folder-add="row.node.path"
            @click="namingUnder = row.node.path"
          >
            <span class="mdi mdi-folder-plus-outline" />
          </button>
        </li>
        <li
          v-if="namingUnder === row.node.path"
          class="folder-tree-panel__row"
          :style="{ paddingLeft: `${(query ? 1 : row.depth + 1) * 16}px` }"
        >
          <span class="folder-tree-panel__spacer" />
          <span class="mdi mdi-folder-outline folder-tree-panel__naming-icon" />
          <InlineNameInput
            value=""
            :label="t('nav.newSubfolder', { name: row.node.name })"
            data-folder-naming
            @save="(name) => takeSubfolder(row.node.path, name)"
            @cancel="namingUnder = null"
          />
        </li>
      </template>
      <li v-if="newFromQuery" class="folder-tree-panel__row">
        <span class="folder-tree-panel__spacer" />
        <button
          class="folder-tree-panel__folder folder-tree-panel__folder--new"
          type="button"
          data-folder-take-new
          @click="emit('pick', newFromQuery)"
        >
          <span class="mdi mdi-folder-plus-outline" />
          <span>{{ t("folderPicker.takeNew", { path: newFromQuery }) }}</span>
        </button>
      </li>
      <li v-else-if="rows.length === 0" class="folder-tree-panel__empty">
        {{ t("folderPicker.none") }}
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

import { usePageScrollLock } from "@/composables/panels/usePageScrollLock";
import { CATEGORY_SEPARATOR } from "@/constants/entries";
import { cleanFolderPath } from "@/utils/categories/categoryPath";
import { buildCategoryTree, type CategoryNode } from "@/utils/categories/categoryTree";

import InlineNameInput from "./InlineNameInput.vue";
import PopoverClose from "./PopoverClose.vue";

/**
 * The folder tree as a small panel with a search, like the navigation: branches open by the
 * chevron, a click on a folder picks it. The branch of `current` starts open.
 *
 * A new folder can be picked too (0.17-Fund 3): a search that names no folder offers itself as
 * a new one, and the "+" of a folder names a subfolder right in the tree, like renaming in the
 * navigation. Picking it only sets the path; HA gets the folder when the form around saves.
 */
const props = defineProps<{
  folders: readonly string[];
  current?: string;
}>();

const emit = defineEmits<{
  pick: [path: string];
  close: [];
}>();

const { t } = useI18n();
const searchInput = useTemplateRef("search");
const query = ref("");
const levels = (props.current ?? "").split("/").filter(Boolean);
const expanded = ref(new Set(levels.map((_, index) => levels.slice(0, index + 1).join("/"))));

const tree = computed(() =>
  buildCategoryTree({ categoryPaths: [], savedFolders: [], allCategoryPaths: props.folders }),
);

type Row = { node: CategoryNode; depth: number };

/** Visible rows: the open branches, or every match (as a full path) while searching. */
const rows = computed<Row[]>(() => {
  const result: Row[] = [];
  const needle = query.value.trim().toLowerCase();
  const walk = ({ nodes, depth }: { nodes: CategoryNode[]; depth: number }): void => {
    for (const node of nodes) {
      if (needle) {
        if (node.path.toLowerCase().includes(needle)) result.push({ node, depth: 0 });
        walk({ nodes: node.children, depth: depth + 1 });
      } else {
        result.push({ node, depth });
        if (expanded.value.has(node.path)) walk({ nodes: node.children, depth: depth + 1 });
      }
    }
  };
  walk({ nodes: tree.value, depth: 0 });

  return result;
});

/** The folder whose "+" was clicked: a name field shows below it. */
const namingUnder = ref<string | null>(null);

/**
 * The search as a new folder, when no folder has that path (case ignored, so no near twin is
 * made); "/" goes deeper. Also offered next to folders that only contain the words.
 */
const newFromQuery = computed(() => {
  const path = cleanFolderPath(query.value);
  if (!path) return null;
  const lower = path.toLowerCase();
  return props.folders.some((folder) => folder.toLowerCase() === lower) ? null : path;
});

/** Enter in the search takes the new folder when it is the only row. */
function takeOnlyNew(): void {
  if (newFromQuery.value && rows.value.length === 0) emit("pick", newFromQuery.value);
}

/** The named subfolder; a "/" in the name goes deeper, as when typing a path. */
function takeSubfolder(parent: string, name: string): void {
  namingUnder.value = null;
  const path = cleanFolderPath(`${parent}${CATEGORY_SEPARATOR}${name}`);
  if (path !== cleanFolderPath(parent)) emit("pick", path);
}

function toggleNode(path: string): void {
  const next = new Set(expanded.value);
  if (!next.delete(path)) next.add(path);
  expanded.value = next;
}

onMounted(() => searchInput.value?.focus());
// Scrolling inside stays inside: the page behind stands still (0.17-Fund 6, usePageScrollLock)
usePageScrollLock();
</script>

<style scoped>
.folder-tree-panel {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
  gap: 8px;
  width: min(420px, 100%);
  min-width: 260px;
  max-height: 340px;
  padding: 10px;
  overflow: hidden;
  border: 1px solid var(--line-strong);
  border-radius: 12px;
  background: var(--surface);
  box-shadow: var(--shadow);
}

.folder-tree-panel__head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.folder-tree-panel__tree {
  margin: 0;
  padding: 0;
  overflow: auto;
  list-style: none;
}

.folder-tree-panel__tree li {
  display: flex;
  align-items: center;
  gap: 2px;
}

.folder-tree-panel__toggle,
.folder-tree-panel__spacer {
  display: grid;
  flex: none;
  place-items: center;
  width: 24px;
  height: 28px;
  border: 0;
  background: none;
  color: var(--faint);
  cursor: pointer;
}

.folder-tree-panel__folder {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 6px;
  min-width: 0;
  height: 28px;
  padding: 0 6px;
  border: 0;
  border-radius: 6px;
  background: none;
  cursor: pointer;
  text-align: left;
}

/* Under the pointer like every clickable row; the current folder keeps its accent */
.folder-tree-panel__folder:hover {
  background: var(--hover);
}

.folder-tree-panel__folder:focus-visible,
.folder-tree-panel__folder--current,
.folder-tree-panel__folder--current:hover {
  background: var(--accent-soft);
  color: var(--accent);
}

.folder-tree-panel__folder .mdi {
  color: var(--faint);
}

/* "+" like in the navigation: shown on hover or focus, always on touch screens */
.folder-tree-panel__add {
  display: grid;
  flex: none;
  place-items: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: 5px;
  background: none;
  color: var(--faint);
  cursor: pointer;
  opacity: 0;
}

.folder-tree-panel__row:hover .folder-tree-panel__add,
.folder-tree-panel__row:focus-within .folder-tree-panel__add {
  opacity: 1;
}

.folder-tree-panel__add:hover {
  background: var(--line);
  color: var(--fg);
}

@media (hover: none) {
  .folder-tree-panel__add {
    opacity: 1;
  }
}

.folder-tree-panel__naming-icon {
  flex: none;
  margin: 0 6px;
  color: var(--faint);
}

.folder-tree-panel__row :deep(.inline-name) {
  flex: 1;
}

.folder-tree-panel__folder--new,
.folder-tree-panel__folder--new .mdi {
  color: var(--accent);
}

.folder-tree-panel__empty {
  padding: 6px;
  color: var(--muted);
}
</style>
