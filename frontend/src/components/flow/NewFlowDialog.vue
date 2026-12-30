<template>
  <DialogFrame
    :is-busy="isBusy"
    :title="t(`newFlow.title.${kind}`)"
    @close="emit('cancel')"
    @submit="submit"
  >
    <p class="new-flow__hint">{{ t(`newFlow.hint.${kind}`) }}</p>

    <label class="field-label field-label--required" :for="nameId">{{ t("newFlow.name") }}</label>
    <input
      :id="nameId"
      ref="nameInput"
      v-model="name"
      :class="{ 'is-missing': required.isMarked('name') }"
      aria-required="true"
      :aria-invalid="required.isMarked('name') || undefined"
      class="field-input"
      autocomplete="off"
      :disabled="isBusy"
    />

    <label class="field-label" :for="folderId">{{ t("newFlow.folder") }}</label>
    <FolderPathField
      :id="folderId"
      v-model="folder"
      :folders="allPaths"
      :label="t('newFlow.folder')"
      :placeholder="t('detail.categoryPlaceholder')"
      :disabled="isBusy"
    />

    <template #buttons>
      <MissingNote :labels="required.openLabels.value" />
      <button class="btn" type="button" :disabled="isBusy" @click="emit('cancel')">
        {{ t("common.cancel") }}
      </button>
      <button
        class="btn btn--primary"
        type="submit"
        :class="{ 'btn--dimmed': !required.isComplete.value }"
        :disabled="isBusy"
        :aria-disabled="!required.isComplete.value || undefined"
        :aria-busy="isBusy"
      >
        {{ t("common.create") }}
      </button>
    </template>
  </DialogFrame>
</template>

<script setup lang="ts">
import { onMounted, ref, useId, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

import DialogFrame from "@/components/common/DialogFrame.vue";
import FolderPathField from "@/components/common/FolderPathField.vue";
import MissingNote from "@/components/common/MissingNote.vue";
import { useRequiredFields } from "@/composables/forms/useRequiredFields";
import type { NamedKind, NewFlow } from "@/services/flowsService";

/** Name and folder of a new, empty automation, script or scene; it is filled in afterwards. */
const props = defineProps<{
  kind: NamedKind;
  /** Folder to suggest, usually the one selected in the tree. */
  initialFolder: string | null;
  /** Existing folder paths, offered as suggestions. */
  allPaths: string[];
  isBusy: boolean;
}>();

const emit = defineEmits<{
  cancel: [];
  confirm: [flow: NewFlow];
}>();

const { t } = useI18n();
const nameId = useId();
const folderId = useId();
const nameInput = useTemplateRef("nameInput");

const name = ref("");
const folder = ref(props.initialFolder ?? "");

/** The name is required: "*", and marked on a click on the button while empty. */
const required = useRequiredFields(() => [
  {
    key: "name",
    label: t("newFlow.name"),
    isEmpty: name.value.trim() === "",
    focusTarget: () => nameInput.value,
  },
]);

function submit(): void {
  const trimmedName = name.value.trim();

  if (!required.check()) return;

  emit("confirm", {
    kind: props.kind,
    name: trimmedName,
    categoryPath: folder.value.trim() || null,
  });
}

onMounted(() => nameInput.value?.focus());
</script>

<style scoped>
.new-flow__hint {
  margin: 0;
  color: var(--muted);
  font-size: var(--font-size-13);
}
</style>
