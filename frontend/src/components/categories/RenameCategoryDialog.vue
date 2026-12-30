<template>
  <!-- The app's dialog frame (Escape, scrolling inside, buttons always in view); the problem line
       is kept so the dialog never grows when it appears (docs/ui/layout.md → "Dialog size") -->
  <DialogFrame
    :is-busy="isBusy"
    :title="t('rename.title')"
    @close="emit('cancel')"
    @submit="submit"
  >
    <p class="rename-dialog__hint">{{ t("rename.hint") }}</p>

    <FormSection is-flat>
      <FormField
        v-slot="{ field }"
        :label="t('rename.name')"
        is-required
        :problem="problem || undefined"
        is-problem-reserved
      >
        <input
          v-bind="field"
          ref="input"
          v-model="name"
          :class="{ 'is-missing': required.isMarked('name') }"
          :aria-invalid="required.isMarked('name') || Boolean(problem) || undefined"
          class="field-input rename-dialog__input"
          autocomplete="off"
          :disabled="isBusy"
        />
      </FormField>
    </FormSection>

    <div class="rename-dialog__preview">
      <div class="rename-dialog__preview-title">{{ t("rename.preview") }}</div>
      <p v-if="affectedPaths.length === 0">{{ t("rename.noneInHa") }}</p>
      <div v-for="path in affectedPaths" :key="path" class="rename-dialog__change">
        <code>{{ path }}</code>
        <span class="mdi mdi-arrow-right" />
        <code class="rename-dialog__new">{{
          replacePathPrefix({ path, from: folderPath, to: newPath })
        }}</code>
      </div>
    </div>

    <template #buttons>
      <MissingNote :labels="required.openLabels.value" />
      <button class="btn" type="button" :disabled="isBusy" @click="emit('cancel')">
        {{ t("rename.cancel") }}
      </button>
      <button
        class="btn btn--primary"
        type="submit"
        :class="{ 'btn--dimmed': !canSubmit }"
        :disabled="isBusy || newPath === folderPath"
        :aria-disabled="!canSubmit || undefined"
        :aria-busy="isBusy"
      >
        {{ t("rename.confirm") }}
      </button>
    </template>
  </DialogFrame>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

import { CATEGORY_SEPARATOR } from "@/constants/entries";
import { isPlainName } from "@/core/entries/plainName";
import DialogFrame from "@/components/common/DialogFrame.vue";
import FormField from "@/components/common/FormField.vue";
import FormSection from "@/components/common/FormSection.vue";
import MissingNote from "@/components/common/MissingNote.vue";
import { useRequiredFields } from "@/composables/forms/useRequiredFields";
import {
  isSameOrBelow,
  lastLevel,
  renameLastLevel,
  replacePathPrefix,
} from "@/utils/categories/categoryPath";

const props = defineProps<{
  /** The folder to rename, e.g. "Haus/Terrasse". */
  folderPath: string;
  /** All folder paths that exist, to preview the changes and warn about duplicates. */
  allPaths: string[];
  isBusy: boolean;
}>();

const emit = defineEmits<{
  cancel: [];
  confirm: [newPath: string];
}>();

const { t } = useI18n();
const input = useTemplateRef("input");
const name = ref(lastLevel(props.folderPath));
// The dialog checks against the folders the user saw when it opened, not against its own result:
// while the rename runs the new path is already in `allPaths` and would flash "exists".
const pathsAtOpen = [...props.allPaths];

/** The name is required: "*", and marked on a click on the button while empty. */
const required = useRequiredFields(() => [
  {
    key: "name",
    label: t("rename.name"),
    isEmpty: name.value.trim() === "",
    focusTarget: () => input.value,
  },
]);

const trimmedName = computed(() => name.value.trim());
const newPath = computed(() =>
  renameLastLevel({ path: props.folderPath, newName: trimmedName.value }),
);
const affectedPaths = computed(() =>
  pathsAtOpen.filter((path) => isSameOrBelow({ path, ancestor: props.folderPath })),
);

const problem = computed(() => {
  if (trimmedName.value.includes(CATEGORY_SEPARATOR)) return t("rename.slashNotAllowed");
  if (!isPlainName(trimmedName.value)) return t("common.nameCharacters");
  if (!isPlainName(newPath.value)) return t("common.parentNameCharacters");

  const isTaken = newPath.value !== props.folderPath && pathsAtOpen.includes(newPath.value);

  return isTaken ? t("rename.exists") : "";
});

const canSubmit = computed(
  () => trimmedName.value !== "" && !problem.value && newPath.value !== props.folderPath,
);

function submit(): void {
  if (!required.check()) return;
  // The reason is already shown below the name.
  if (!canSubmit.value) {
    input.value?.focus();
    return;
  }

  emit("confirm", newPath.value);
}

onMounted(() => {
  input.value?.focus();
  input.value?.select();
});
</script>

<style scoped>
.rename-dialog__hint {
  margin: 0;
  color: var(--muted);
}

.rename-dialog__preview p {
  margin: 0;
  color: var(--muted);
}

.rename-dialog__preview {
  display: grid;
  gap: 6px;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  background: var(--surface-2);
  font-size: var(--font-size-13);
}

.rename-dialog__preview-title {
  color: var(--faint);
  font-size: var(--font-size-11-5);
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.rename-dialog__change {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.rename-dialog__change code {
  padding: 1px 6px;
  border: 1px solid var(--line);
  border-radius: 5px;
  background: var(--surface);
}

.rename-dialog__change .mdi {
  color: var(--faint);
}

.rename-dialog__change .rename-dialog__new {
  border-color: var(--accent);
  color: var(--accent);
}
</style>
