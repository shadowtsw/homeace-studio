<template>
  <div class="bundle-row__alternatives">
    <template v-if="alternatives.length">
      <span>{{ t("entitySorting.suggestions.rather") }}</span>
      <button
        v-for="path in alternatives"
        :key="path"
        class="bundle-row__chip"
        type="button"
        @click="sorting.pick({ key: bundleKey, target: path })"
      >
        {{ path }}
      </button>
    </template>
    <span ref="picker" class="bundle-row__picker">
      <button
        class="bundle-row__pick-button"
        type="button"
        :aria-expanded="isTreeOpen"
        @click="isTreeOpen = !isTreeOpen"
      >
        <span class="mdi mdi-file-tree-outline" />
        {{
          target
            ? t("entitySorting.suggestions.otherFolder")
            : t("entitySorting.suggestions.chooseFolder")
        }}
      </button>
      <!-- A new folder comes from the panel itself: its search or "+" at a folder (0.17-Fund 3) -->
      <FolderTreePanel
        v-if="isTreeOpen"
        class="bundle-row__tree"
        :folders="folderOptions"
        :current="target ?? ''"
        @pick="pickFolder"
        @close="isTreeOpen = false"
      />
    </span>
  </div>
</template>

<script setup lang="ts">
import { onClickOutside } from "@vueuse/core";
import { ref, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

import FolderTreePanel from "@/components/common/FolderTreePanel.vue";
import { useEntitySortingStore } from "@/stores/entitySortingStore";

/** Another folder for a bundle: one of the alternatives, or a folder from the tree (also a new one). */
const props = defineProps<{
  bundleKey: string;
  /** The folder the bundle goes to now; null when it has none. */
  target: string | null;
  /** Other folders worth a click. */
  alternatives: string[];
  /** Existing folders and new ones of this session, for "Anderer Ordner …". */
  folderOptions: string[];
}>();

const { t } = useI18n();
const sorting = useEntitySortingStore();
const isTreeOpen = ref(false);
const picker = useTemplateRef("picker");

onClickOutside(picker, () => (isTreeOpen.value = false));

function pickFolder(path: string): void {
  isTreeOpen.value = false;
  sorting.pick({ key: props.bundleKey, target: path });
}
</script>

<style scoped>
.bundle-row__alternatives {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: 2px;
  color: var(--faint);
  font-size: var(--font-size-12-5);
}

.bundle-row__chip {
  padding: 1px 9px;
  border: 1px dashed var(--line-strong);
  border-radius: 999px;
  background: transparent;
  color: var(--fg);
  cursor: pointer;
  font-size: var(--font-size-12);
}

.bundle-row__chip:hover {
  border-color: var(--accent);
  border-style: solid;
  color: var(--accent);
}

.bundle-row__picker {
  position: relative;
}

.bundle-row__pick-button {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 26px;
  padding: 0 9px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-sm);
  background: var(--surface-2);
  color: var(--muted);
  cursor: pointer;
  font-size: var(--font-size-12);
}

.bundle-row__pick-button:hover {
  border-color: var(--accent);
  color: var(--accent);
}

.bundle-row__tree {
  position: absolute;
  top: calc(100% + 4px);
  left: 0;
  z-index: 6;
}
</style>
