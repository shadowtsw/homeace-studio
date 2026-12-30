<template>
  <DialogFrame
    :is-busy="isBusy"
    :title="title ?? t('move.title', { count }, count)"
    @close="emit('cancel')"
    @submit="submit"
  >
    <label class="field-label" :for="folderId">{{ t("move.folder") }}</label>
    <FolderPathField
      :id="folderId"
      ref="folderField"
      v-model="folder"
      :folders="allPaths"
      :label="t('move.folder')"
      :placeholder="t('detail.categoryPlaceholder')"
      :disabled="isBusy"
    />
    <p class="move__hint">{{ t("move.hint") }}</p>

    <template #buttons>
      <button class="btn" type="button" :disabled="isBusy" @click="emit('cancel')">
        {{ t("common.cancel") }}
      </button>
      <button
        class="btn btn--primary"
        type="submit"
        :disabled="isBusy || !target"
        :aria-busy="isBusy"
      >
        {{ isBusy ? t("move.running") : t("move.confirm") }}
      </button>
    </template>
  </DialogFrame>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, useId, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

import DialogFrame from "@/components/common/DialogFrame.vue";
import FolderPathField from "@/components/common/FolderPathField.vue";
import { normalizeFolderPath } from "@/utils/categories/cleanupSelection";

/** Target folder for ticked entries or one entity; a new folder is created on the way. */
defineProps<{
  count: number;
  allPaths: string[];
  isBusy: boolean;
  /** Instead of "N Einträge verschieben", e.g. for one entity. */
  title?: string;
}>();

const emit = defineEmits<{
  cancel: [];
  confirm: [path: string];
}>();

const { t } = useI18n();
const folderId = useId();
const folderField = useTemplateRef("folderField");
const folder = ref("");
const target = computed(() => normalizeFolderPath(folder.value));

function submit(): void {
  if (target.value) emit("confirm", target.value);
}

onMounted(() => folderField.value?.input?.focus());
</script>

<style scoped>
.move__hint {
  margin: 0;
  color: var(--muted);
  font-size: var(--font-size-12-5);
}
</style>
