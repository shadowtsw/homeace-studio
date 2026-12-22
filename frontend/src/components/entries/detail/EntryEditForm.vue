<template>
  <!-- Variante A (docs/ui/layout.md → "Edit fields"): name, icon and labels, each on its own row;
       the area is in the card "Ort" below. -->
  <form class="entry-edit" @submit.prevent="save">
    <FormSection :title="t('detail.identity')">
      <FormField v-slot="{ field }" :label="t('detail.name')" :hint="nameHint">
        <input
          v-bind="field"
          v-model="name"
          class="field-input"
          autocomplete="off"
          :disabled="isBusy"
          data-entry-name
        />
      </FormField>
      <!-- On the field: IconField has several roots and passes no attributes on -->
      <FormField :label="t('detail.icon')" is-group data-entry-icon>
        <IconField
          v-model="icon"
          :fallback="fallbackIcon"
          :label="t('detail.icon')"
          :is-disabled="isBusy"
        />
      </FormField>
      <FormField :label="t('detail.labels')" is-group>
        <!-- The given labels as chips; "+ Label" opens the picker, which never covers them. -->
        <div ref="labelField" class="entry-edit__labels">
          <LabelChip
            v-for="label in pickedLabels"
            :key="label.labelId"
            :label="label"
            is-removable
            :is-disabled="isBusy"
            @remove="toggleLabel(label.labelId)"
          />
          <button
            class="btn btn--small"
            type="button"
            :disabled="isBusy"
            :aria-expanded="isPickerOpen"
            data-label-toggle
            @click="isPickerOpen = !isPickerOpen"
          >
            <span class="mdi mdi-plus" />{{ t("labels.add") }}
          </button>
        </div>
        <LabelPicker
          v-if="isPickerOpen && labelField"
          :field="labelField"
          :labels="labels"
          :checked-ids="labelIds"
          :counts="labelActions.counts.value"
          :is-busy="labelActions.isBusy.value"
          @toggle="toggleLabel"
          @create="createLabel"
          @update="(labelId, fields) => void labelActions.update({ labelId, fields })"
          @delete="deleteLabel"
          @close="isPickerOpen = false"
        />
      </FormField>

      <div class="entry-edit__buttons">
        <span class="entry-edit__hint">{{ t("detail.nameHint") }}</span>
        <button class="btn" type="button" :disabled="isBusy || !isDirty" @click="reset">
          {{ t("common.reset") }}
        </button>
        <button
          class="btn btn--primary"
          type="submit"
          :disabled="isBusy || !isDirty"
          :aria-busy="isBusy"
        >
          {{ t("common.save") }}
        </button>
      </div>
    </FormSection>
  </form>
</template>

<script setup lang="ts">
import { computed, ref, toRef, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import FormField from "@/components/common/FormField.vue";
import FormSection from "@/components/common/FormSection.vue";
import IconField from "@/components/iconpicker/IconField.vue";
import LabelChip from "@/components/labels/LabelChip.vue";
import LabelPicker from "@/components/labels/LabelPicker.vue";
import { useLabelActions } from "@/composables/actions/useLabelActions";
import { useEntryForm } from "@/composables/useEntryForm";
import { useEditorStore } from "@/stores/editorStore";
import type { Entry, EntryChanges, Label } from "@/types/entry";
import { toggleItem } from "@/utils/list";

const props = defineProps<{
  entry: Entry;
  labels: Label[];
  /** Shown in the preview while the icon field is empty or not an mdi icon. */
  fallbackIcon: string;
  isBusy: boolean;
}>();

const emit = defineEmits<{
  save: [changes: EntryChanges];
}>();

const { t } = useI18n();

// The area stays in the form values but is never edited here: "Ort" saves it, and only what the
// user changed is sent, so this form never sends it.
const { name, icon, labelIds, isDirty, reset, save } = useEntryForm({
  entry: toRef(props, "entry"),
  onSave: (changes) => emit("save", changes),
});

/**
 * Renaming writes the name into the flow's file too (Fund 104); outside automations.yaml / scripts.yaml
 * HA does not let HomeAce, nor does a number HomeAce could only save rounded; the field says so
 * before saving. Known once the flow was read.
 */
const editorStore = useEditorStore();
const nameHint = computed(() => {
  const flow = editorStore.flow;
  if (flow?.entityId !== props.entry.entityId || flow.isEditable || flow.blueprint)
    return undefined;
  const alias = typeof flow.config.alias === "string" ? flow.config.alias : props.entry.name;
  if (flow.hasUnsafeNumber) return t("detail.nameStaysInFileNumber", { alias });
  return t("detail.nameStaysInFile", { alias });
});

// ---- labels: given ones as chips, the picker for the rest ----------------------------------

const labelActions = useLabelActions();
const labelField = useTemplateRef<HTMLElement>("labelField");
const isPickerOpen = ref(false);

/** The ticked labels with name, colour and icon; one HA no longer knows keeps the entry's name. */
const pickedLabels = computed(() =>
  labelIds.value.map(
    (labelId) =>
      props.labels.find((label) => label.labelId === labelId) ?? {
        labelId,
        name: props.entry.labels.find((label) => label.labelId === labelId)?.name ?? labelId,
        icon: null,
        color: null,
      },
  ),
);

/** A new label is made in HA right away and ticked here; "Speichern" gives it to the entry. */
async function createLabel(name: string): Promise<void> {
  const label = await labelActions.create(name);
  if (label && !labelIds.value.includes(label.labelId)) {
    labelIds.value = [...labelIds.value, label.labelId];
  }
}

function deleteLabel(label: Label): void {
  isPickerOpen.value = false;
  void labelActions.startDelete(label);
}

// Another entry: the picker belongs to the old one
watch(
  () => props.entry.entityId,
  () => (isPickerOpen.value = false),
);

function toggleLabel(labelId: string): void {
  labelIds.value = toggleItem({ items: labelIds.value, item: labelId });
}
</script>

<style scoped>
.entry-edit__labels {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.entry-edit__buttons {
  display: flex;
  grid-column: 1 / -1;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}

.entry-edit__hint {
  flex: 1;
  color: var(--faint);
  font-size: 12.5px;
}
</style>
