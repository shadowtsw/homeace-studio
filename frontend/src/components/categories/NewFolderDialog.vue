<template>
  <DialogFrame
    :is-busy="isBusy"
    :title="parent ? t('folder.titleSub', { name: lastLevel(parent) }) : t('folder.title')"
    @close="emit('cancel')"
    @submit="submit"
  >
    <p class="new-folder__hint">{{ t("folder.hint") }}</p>

    <!-- The dialog is the card; a line is kept for the problem, so it never grows
         (docs/ui/layout.md → "Edit fields", "Dialog size") -->
    <FormSection is-flat>
      <FormField
        v-slot="{ field }"
        :label="t('folder.name')"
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
          class="field-input"
          autocomplete="off"
          :disabled="isBusy"
        />
      </FormField>
    </FormSection>

    <div v-if="isTechnicalDetailsVisible" class="new-folder__preview">
      <span>{{ t("folder.inHa") }}</span>
      <code>{{ path || "…" }}</code>
    </div>

    <template #buttons>
      <MissingNote :labels="required.openLabels.value" />
      <button class="btn" type="button" :disabled="isBusy" @click="emit('cancel')">
        {{ t("common.cancel") }}
      </button>
      <button
        class="btn btn--primary"
        type="submit"
        :class="{ 'btn--dimmed': !canSubmit }"
        :disabled="isBusy"
        :aria-disabled="!canSubmit || undefined"
        :aria-busy="isBusy"
      >
        {{ t("common.create") }}
      </button>
    </template>
  </DialogFrame>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

import DialogFrame from "@/components/common/DialogFrame.vue";
import FormField from "@/components/common/FormField.vue";
import FormSection from "@/components/common/FormSection.vue";
import MissingNote from "@/components/common/MissingNote.vue";
import { useRequiredFields } from "@/composables/forms/useRequiredFields";
import { CATEGORY_SEPARATOR } from "@/constants/entries";
import { isPlainName } from "@/core/entries/plainName";
import { lastLevel } from "@/utils/categories/categoryPath";

const props = defineProps<{
  /** Folder to create the new one in; null for a top-level folder. */
  parent: string | null;
  /** All folder paths that exist, to warn about duplicates. */
  allPaths: string[];
  isBusy: boolean;
  /** The name HA gets is a technical detail; shown only with "Technische Details". */
  isTechnicalDetailsVisible: boolean;
}>();

const emit = defineEmits<{
  cancel: [];
  confirm: [path: string];
}>();

const { t } = useI18n();
const input = useTemplateRef("input");
const name = ref("");
// Checked against the folders the user saw when the dialog opened, not against its own result:
// while the folder is created its path is already in `allPaths` and would flash "exists".
const pathsAtOpen = [...props.allPaths];

/** The name is required: "*", and marked on a click on the button while empty. */
const required = useRequiredFields(() => [
  {
    key: "name",
    label: t("folder.name"),
    isEmpty: name.value.trim() === "",
    focusTarget: () => input.value,
  },
]);

const trimmedName = computed(() => name.value.trim());
const path = computed(() => {
  if (!trimmedName.value) return "";

  return props.parent ? props.parent + CATEGORY_SEPARATOR + trimmedName.value : trimmedName.value;
});

const problem = computed(() => {
  if (trimmedName.value.includes(CATEGORY_SEPARATOR)) return t("rename.slashNotAllowed");
  // Only the parent can have one when the name is plain: it is renamed first (0.18.0)
  if (!isPlainName(trimmedName.value)) return t("common.nameCharacters");
  if (!isPlainName(path.value)) return t("common.parentNameCharacters");

  return pathsAtOpen.includes(path.value) ? t("rename.exists") : "";
});

const canSubmit = computed(() => trimmedName.value !== "" && !problem.value);

function submit(): void {
  if (!required.check()) return;
  // The reason is already shown below the name.
  if (problem.value) {
    input.value?.focus();
    return;
  }

  emit("confirm", path.value);
}

onMounted(() => input.value?.focus());
</script>

<style scoped>
.new-folder__hint {
  margin: 0;
  color: var(--muted);
}

.new-folder__preview {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  background: var(--surface-2);
  color: var(--muted);
  font-size: var(--font-size-13);
}

.new-folder__preview code {
  padding: 1px 6px;
  border: 1px solid var(--accent);
  border-radius: 5px;
  background: var(--surface);
  color: var(--accent);
}
</style>
