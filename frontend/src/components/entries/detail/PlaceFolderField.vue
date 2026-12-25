<template>
  <FormField v-slot="{ id }" :label="t('detail.category')" :hint="t('detail.categoryHint')">
    <FolderPathField
      :id="id"
      v-model="folder"
      :folders="allPaths"
      :label="t('detail.category')"
      :placeholder="t('detail.categoryPlaceholder')"
      :disabled="isDisabled"
      data-place-folder
    />
    <button
      v-if="folder.trim() !== ''"
      class="place-folder__remove"
      type="button"
      :disabled="isDisabled"
      @click="folder = ''"
    >
      {{ t("detail.removeCategory") }}
    </button>
  </FormField>
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";

import FolderPathField from "@/components/common/FolderPathField.vue";
import FormField from "@/components/common/FormField.vue";

/**
 * The folder in the card "Ort" (entry and entity): a path to type or pick from the tree; empty
 * means no folder. "Aus dem Ordner nehmen" empties it; like everything in the card, "Speichern"
 * moves it. Dragging in the list and "Verschieben" from the context menu still move at once.
 */
defineProps<{
  /** Existing folder paths, offered as suggestions. */
  allPaths: string[];
  isDisabled: boolean;
}>();

const folder = defineModel<string>({ required: true });

const { t } = useI18n();
</script>

<style scoped>
.place-folder__remove {
  justify-self: start;
  padding: 0;
  border: 0;
  background: none;
  color: var(--accent);
  cursor: pointer;
  font-size: var(--font-size-12-5);
  font-weight: 600;
}

.place-folder__remove:disabled {
  opacity: 0.5;
  cursor: default;
}
</style>
