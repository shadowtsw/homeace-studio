<template>
  <div ref="root" class="folder-path-field">
    <div class="folder-path-field__row">
      <span class="folder-path-field__box">
        <input
          :id="id"
          ref="input"
          v-model="path"
          class="field-input folder-path-field__input"
          :class="{ 'folder-path-field__input--new': isNew }"
          :placeholder="placeholder"
          :aria-label="label"
          role="combobox"
          :aria-expanded="suggestions.length > 0"
          autocomplete="off"
          :disabled="disabled"
          @focus="isTyping = true"
          @input="onInput"
          @keydown="onKey"
        />
        <span
          v-if="isNew"
          class="folder-path-field__new"
          :title="t('folderPicker.isNewTitle')"
          data-folder-new
          >{{ t("folderPicker.isNew") }}</span
        >
      </span>
      <button
        ref="openButton"
        class="btn btn--sm folder-path-field__open"
        type="button"
        :aria-expanded="isTreeOpen"
        :title="t('folderPicker.open')"
        :disabled="disabled"
        @click="isTreeOpen ? (isTreeOpen = false) : openTree()"
      >
        <span class="mdi mdi-file-tree-outline" />{{ t("folderPicker.open") }}
      </button>
    </div>

    <ul
      v-if="suggestions.length > 0"
      class="folder-path-field__suggestions"
      :style="panelStyle"
      role="listbox"
      data-own-scroll
    >
      <li
        v-for="(folder, index) in suggestions"
        :key="folder"
        role="option"
        :aria-selected="index === active"
        :class="{ 'folder-path-field__suggestion--active': index === active }"
        @mousedown.prevent="pick(folder)"
        @mousemove="active = index"
      >
        <span class="mdi mdi-folder-outline" />
        <span>
          {{ split(folder).before }}<mark>{{ split(folder).match }}</mark
          >{{ split(folder).after }}
        </span>
      </li>
    </ul>

    <FolderTreePanel
      v-if="isTreeOpen"
      class="folder-path-field__panel"
      :style="panelStyle"
      :folders="folders"
      :current="path"
      @pick="pick"
      @close="closeTree"
    />
  </div>
</template>

<script setup lang="ts">
import { onClickOutside, useEventListener } from "@vueuse/core";
import { computed, nextTick, ref, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import { usePageScrollLock } from "@/composables/panels/usePageScrollLock";
import { cleanFolderPath } from "@/utils/categories/categoryPath";

import FolderTreePanel from "./FolderTreePanel.vue";

/**
 * A folder path to type or to pick from the folder tree, in HomeAce's look; used wherever a folder is
 * chosen, so no place shows the browser's own (system-looking) list. While typing, matching
 * folders show below (↑↓ and Enter); "Aus dem Baum …" opens the tree. With `appendsSeparator` a "/"
 * follows a picked folder, so the user can go on typing or add a placeholder.
 */
const props = defineProps<{
  folders: readonly string[];
  label: string;
  placeholder?: string;
  appendsSeparator?: boolean;
  /** For a `<label for>` outside. */
  id?: string;
  disabled?: boolean;
}>();

const path = defineModel<string>({ required: true });

const MAX_SUGGESTIONS = 8;
/** The height of the list and the tree; with less room below the field, they open upwards. */
const ROOM = { suggestions: 270, tree: 340 } as const;
/**
 * The list and the tree: as wide as the field, between `minWidth` and `width`; their distance
 * to the field and to the window edges (as EntityPickButton).
 */
const PANEL = { width: 420, minWidth: 260, gap: 4, margin: 12 } as const;

const { t } = useI18n();
const root = useTemplateRef("root");
const input = useTemplateRef("input");
const openButton = useTemplateRef("openButton");
const isTreeOpen = ref(false);
/** The list shows only while the user types, not when the field just has a value. */
const isTyping = ref(false);
const active = ref(-1);
/**
 * Where the list and the tree sit: fixed in the window, so a small dialog around neither cuts them
 * off nor scrolls (0.17-Fund 7), as the app's entity picker does (EntityPickButton). Below the
 * field when it fits, otherwise on the side with more room.
 */
const panelStyle = ref<Record<string, string>>({});
function placeFor(needed: number): void {
  const box = root.value?.getBoundingClientRect();
  if (!box) return;

  const below = window.innerHeight - box.bottom - PANEL.gap - PANEL.margin;
  const above = box.top - PANEL.gap - PANEL.margin;
  const opensUp = below < needed && above > below;

  const fitting = Math.min(PANEL.width, Math.max(box.width, PANEL.minWidth));
  const width = Math.min(fitting, window.innerWidth - 2 * PANEL.margin);
  const rightmostLeft = window.innerWidth - width - PANEL.margin;
  const left = Math.min(Math.max(PANEL.margin, box.left), rightmostLeft);

  panelStyle.value = {
    left: `${left}px`,
    width: `${width}px`,
    minWidth: "0",
    maxHeight: `${Math.max(0, Math.min(needed, opensUp ? above : below))}px`,
    ...(opensUp
      ? { bottom: `${window.innerHeight - box.top + PANEL.gap}px` }
      : { top: `${box.bottom + PANEL.gap}px` }),
  };
}
// The matches below the field: scrolling there leaves the page behind still (0.17-Fund 6); the
// tree locks it itself (FolderTreePanel)
usePageScrollLock(() => suggestions.value.length > 0);

/**
 * A path no folder has yet (typed, or new from the tree): marked "neu", since HA gets the folder
 * only when the form saves. Not for rule targets with placeholders like "{Bereich}".
 */
const isNew = computed(() => {
  const clean = cleanFolderPath(path.value);
  if (!clean || clean.includes("{")) return false;
  const lower = clean.toLowerCase();
  return !props.folders.some((folder) => folder.toLowerCase() === lower);
});

/** The part of the path being typed: what follows the last "/" of a known folder, or all of it. */
const needle = computed(() => path.value.trim().toLowerCase());

const suggestions = computed(() => {
  if (!isTyping.value || !needle.value) return [];

  return props.folders
    .filter(
      (folder) =>
        folder.toLowerCase().includes(needle.value) && folder.toLowerCase() !== needle.value,
    )
    .sort((first, second) => rank(first) - rank(second) || first.localeCompare(second))
    .slice(0, MAX_SUGGESTIONS);
});

/** Folders starting with what is typed come first. */
function rank(folder: string): number {
  return folder.toLowerCase().startsWith(needle.value) ? 0 : 1;
}

function split(folder: string): { before: string; match: string; after: string } {
  const start = folder.toLowerCase().indexOf(needle.value);
  if (start < 0) return { before: folder, match: "", after: "" };

  const end = start + needle.value.length;
  return {
    before: folder.slice(0, start),
    match: folder.slice(start, end),
    after: folder.slice(end),
  };
}

function onInput(): void {
  isTyping.value = true;
  active.value = -1;
}

function onKey(event: KeyboardEvent): void {
  if (!suggestions.value.length) return;

  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    const step = event.key === "ArrowDown" ? 1 : -1;
    const count = suggestions.value.length;
    active.value = (active.value + step + count) % count;
  } else if (event.key === "Enter" && active.value >= 0) {
    pick(suggestions.value[active.value] as string);
  } else if (event.key === "Escape") {
    isTyping.value = false;
  } else {
    return;
  }
  // The list handled it: no form submit, no closing of the window around.
  event.preventDefault();
  event.stopPropagation();
}

/** The tree closes; the focus goes back to the button that opened it. */
function closeTree(): void {
  isTreeOpen.value = false;
  openButton.value?.focus();
}

// While the tree is open, Escape closes only the tree, wherever the focus is: a click on an empty
// spot of the tree leaves it on the page, and the dialog around would close (review B4-01).
useEventListener(
  window,
  "keydown",
  (event: KeyboardEvent) => {
    if (event.key !== "Escape" || !isTreeOpen.value) return;
    // Naming a new folder in the tree: Escape only drops the name, the tree stays (0.17-Fund 3)
    if (event.target instanceof HTMLElement && "folderNaming" in event.target.dataset) return;
    event.preventDefault();
    event.stopPropagation();
    closeTree();
  },
  { capture: true },
);

async function openTree(): Promise<void> {
  isTyping.value = false;
  placeFor(ROOM.tree);
  isTreeOpen.value = true;
}

watch(
  () => suggestions.value.length > 0,
  (isShown) => isShown && placeFor(ROOM.suggestions),
);

async function pick(folder: string): Promise<void> {
  path.value = props.appendsSeparator ? `${folder}/` : folder;
  isTreeOpen.value = false;
  isTyping.value = false;
  active.value = -1;
  await nextTick();
  const element = input.value;
  element?.focus();
  element?.setSelectionRange(path.value.length, path.value.length);
}

onClickOutside(root, () => {
  isTreeOpen.value = false;
  isTyping.value = false;
});

// The list and the tree stay at their place in the window: they close when something around
// scrolls or the window changes size (scrolling inside them is fine), as the entity picker does.
function closeAll(): void {
  isTreeOpen.value = false;
  isTyping.value = false;
}
useEventListener(
  document,
  "scroll",
  (event: Event) => {
    const isInside = root.value?.contains(event.target as Node) ?? false;
    if ((isTreeOpen.value || suggestions.value.length > 0) && !isInside) closeAll();
  },
  { capture: true, passive: true },
);
useEventListener(window, "resize", () => {
  if (isTreeOpen.value || suggestions.value.length > 0) closeAll();
});

/** For callers that insert at the cursor (placeholders). */
defineExpose({ input });
</script>

<style scoped>
.folder-path-field {
  position: relative;
  flex: 1 1 220px;
  min-width: 0;
}

.folder-path-field__row {
  display: flex;
  gap: 6px;
}

.folder-path-field__box {
  position: relative;
  display: flex;
  flex: 1;
  min-width: 0;
}

.folder-path-field__input {
  flex: 1;
  min-width: 0;
}

/* Room for the mark, so the path never runs under it */
.folder-path-field__input--new {
  padding-right: 64px;
}

/* Like the "neu" of new folders elsewhere (area tidy-up) */
.folder-path-field__new {
  position: absolute;
  top: 50%;
  right: 8px;
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--accent-soft);
  color: var(--accent);
  font-size: var(--font-size-11);
  font-weight: 700;
  pointer-events: none;
  transform: translateY(-50%);
}

.folder-path-field__open {
  height: 36px;
}

/* Fixed in the window; placeFor() sets where and how big. Above the dialog it opens from. */
.folder-path-field__suggestions,
.folder-path-field__panel {
  position: fixed;
  z-index: var(--layer-130);
}

.folder-path-field__suggestions {
  overflow-y: auto;
  margin: 0;
  padding: 6px;
  list-style: none;
  border: 1px solid var(--line-strong);
  border-radius: 12px;
  background: var(--surface);
  box-shadow: var(--shadow);
}

.folder-path-field__suggestions li {
  display: flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 8px;
  border-radius: 6px;
  cursor: pointer;
}

.folder-path-field__suggestions .mdi {
  color: var(--faint);
}

.folder-path-field__suggestions mark {
  background: none;
  color: var(--accent);
  font-weight: 700;
}

.folder-path-field__suggestion--active {
  background: var(--accent-soft);
}
</style>
