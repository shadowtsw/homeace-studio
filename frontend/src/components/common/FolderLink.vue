<template>
  <button
    class="folder-link"
    type="button"
    data-folder-link
    :title="title"
    :aria-label="title"
    @click="emit('show')"
  >
    <span class="mdi" :class="path ? 'mdi-folder-outline' : 'mdi-folder-off-outline'" />
    <span class="folder-link__text">{{ text }}</span>
    <span class="folder-link__go mdi mdi-format-list-bulleted" aria-hidden="true" />
  </button>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { CATEGORY_SEPARATOR } from "@/constants/entries";

/** Where it lives: one click shows that folder in the list (header of an entry and of an entity). */
const props = defineProps<{
  /** The folder path ("Haus/Küche/Licht"); null: no folder ("Ohne Ordner"). */
  path: string | null;
}>();

const emit = defineEmits<{
  /** Show that folder in the list ("Ohne Kategorie" for null). */
  show: [];
}>();

const { t } = useI18n();

/** Long paths keep their last two folders: "… / Küche / Licht"; the whole path is the title. */
const FOLDER_PARTS_SHOWN = 2;
const parts = computed(() => props.path?.split(CATEGORY_SEPARATOR) ?? []);
const text = computed(() => {
  if (!parts.value.length) return t("detail.noFolder");
  const shown = parts.value.slice(-FOLDER_PARTS_SHOWN).join(" / ");
  return parts.value.length > FOLDER_PARTS_SHOWN ? `… / ${shown}` : shown;
});
const title = computed(() =>
  t("detail.showFolder", {
    path: parts.value.length ? parts.value.join(" / ") : t("detail.noFolder"),
  }),
);
</script>

<style scoped>
/* The frame is there at rest (transparent), so the height never jumps on hover */
.folder-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 100%;
  height: 28px;
  margin: 1px 0 1px -9px;
  padding: 0 8px;
  border: 1px solid transparent;
  border-radius: 8px;
  background: none;
  color: var(--accent);
  font: inherit;
  font-size: var(--font-size-14-5);
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
}

.folder-link .mdi {
  font-size: var(--font-size-18);
}

/* A narrow column cuts the path with "…" instead of a letter */
.folder-link__text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.folder-link__go {
  margin-left: 2px;
  padding-left: 7px;
  border-left: 1px solid transparent;
  visibility: hidden;
}

.folder-link:hover,
.folder-link:focus-visible {
  border-color: var(--accent);
  background: var(--accent-soft);
}

.folder-link:hover .folder-link__go,
.folder-link:focus-visible .folder-link__go {
  visibility: visible;
  border-left-color: var(--accent);
}
</style>
