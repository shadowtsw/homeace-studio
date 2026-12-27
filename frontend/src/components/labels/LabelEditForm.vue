<template>
  <form class="label-edit" @submit.prevent="save">
    <!-- The picker is the card: labels above in the shared style, a line kept for the problem
         (docs/ui/layout.md → "Edit fields") -->
    <FormSection is-flat>
      <FormField
        v-slot="{ field }"
        :label="t('labels.name')"
        is-required
        :problem="problem || undefined"
        is-problem-reserved
      >
        <input
          v-bind="field"
          ref="nameInput"
          v-model="name"
          class="field-input"
          :class="{ 'is-missing': required.isMarked('name') }"
          autocomplete="off"
          :aria-invalid="required.isMarked('name') || Boolean(problem) || undefined"
          :disabled="isBusy"
        />
      </FormField>

      <FormField :label="t('labels.color')" is-group>
        <div class="label-edit__swatches">
          <button
            type="button"
            class="label-edit__swatch label-edit__swatch--none"
            :class="{ 'label-edit__swatch--on': color === null }"
            :title="t('labels.noColor')"
            :aria-label="t('labels.noColor')"
            @click="color = null"
          >
            <span class="mdi mdi-cancel" />
          </button>
          <button
            v-for="item in LABEL_COLORS"
            :key="item.name"
            type="button"
            class="label-edit__swatch"
            :class="{ 'label-edit__swatch--on': color === item.name }"
            :style="{ background: item.css }"
            :title="item.name"
            :aria-label="item.name"
            @click="color = item.name"
          />
        </div>
      </FormField>

      <FormField :label="t('labels.icon')" is-group>
        <IconField
          v-model="icon"
          fallback="mdi-label-outline"
          :label="t('labels.icon')"
          :is-disabled="isBusy"
          is-compact
        />
      </FormField>
    </FormSection>

    <div class="label-edit__preview">
      {{ t("labels.preview") }}
      <LabelChip :label="{ name: name.trim() || label.name, icon: iconValue, color }" />
    </div>
    <p class="label-edit__note">{{ t("labels.usedBy", { count: entryCount }) }}</p>

    <div class="label-edit__buttons">
      <button
        type="button"
        class="btn label-edit__delete"
        :disabled="isBusy"
        @click="emit('delete')"
      >
        <span class="mdi mdi-delete-outline" />{{ t("labels.delete") }}
      </button>
      <span class="label-edit__space" />
      <MissingNote :labels="required.openLabels.value" />
      <button type="button" class="btn" :disabled="isBusy" @click="emit('back')">
        {{ t("labels.back") }}
      </button>
      <button
        type="submit"
        class="btn btn--primary"
        :class="{ 'btn--dimmed': !required.isComplete.value }"
        :disabled="isBusy"
        :aria-disabled="!required.isComplete.value || undefined"
        :aria-busy="isBusy"
      >
        {{ t("labels.save") }}
      </button>
    </div>
  </form>
</template>

<script setup lang="ts">
import { computed, ref, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

import FormField from "@/components/common/FormField.vue";
import FormSection from "@/components/common/FormSection.vue";
import MissingNote from "@/components/common/MissingNote.vue";
import IconField from "@/components/iconpicker/IconField.vue";
import { useRequiredFields } from "@/composables/forms/useRequiredFields";
import type { LabelFields } from "@/services/labelsService";
import type { Label } from "@/types/entry";
import { LABEL_COLORS } from "@/utils/labelColors";
import { isSameTrimmed } from "@/utils/text";

import LabelChip from "./LabelChip.vue";

const props = defineProps<{
  label: Label;
  /** Every label, to refuse a name that exists (HA ignores case). */
  labels: Label[];
  /** How many entries carry it. */
  entryCount: number;
  isBusy: boolean;
}>();

const emit = defineEmits<{ save: [fields: LabelFields]; delete: []; back: [] }>();

const { t } = useI18n();

const name = ref(props.label.name);
const color = ref<string | null>(props.label.color);
const icon = ref(props.label.icon ?? "");
const iconValue = computed(() => icon.value.trim() || null);

/** Checked here first, so the user sees it at once; the backend checks again. */
const problem = ref<string | null>(null);
const nameInput = useTemplateRef("nameInput");

/** The name is required: "*", and marked on a click on "Speichern" while empty. */
const required = useRequiredFields(() => [
  {
    key: "name",
    label: t("labels.name"),
    isEmpty: name.value.trim() === "",
    focusTarget: () => nameInput.value,
  },
]);

function save(): void {
  const trimmed = name.value.trim();
  const lower = trimmed.toLocaleLowerCase();
  const isTaken = props.labels.some(
    (item) => item.labelId !== props.label.labelId && item.name.toLocaleLowerCase() === lower,
  );

  const isRenamed = !isSameTrimmed(trimmed, props.label.name);
  const isUnchanged =
    !isRenamed && color.value === props.label.color && iconValue.value === props.label.icon;

  problem.value = null;
  if (!required.check()) return;
  if (isTaken) problem.value = t("labels.nameTaken", { name: trimmed });
  // Nothing to send: "Speichern" then just leads back, like after a save
  else if (isUnchanged) emit("back");
  // The name only when it changed: an old name from HA (a tab in it) never blocks a new colour
  else {
    emit("save", {
      ...(isRenamed ? { name: trimmed } : {}),
      color: color.value,
      icon: iconValue.value,
    });
  }
}
</script>

<style scoped>
.label-edit {
  display: grid;
  gap: 12px;
  padding: 4px 8px 8px;
}

.label-edit__swatches {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.label-edit__swatch {
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  cursor: pointer;
}

.label-edit__swatch--none {
  background: var(--sunken);
  color: var(--muted);
}

.label-edit__swatch--on {
  box-shadow:
    0 0 0 2px var(--surface),
    0 0 0 4px var(--fg);
}

.label-edit__preview {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--muted);
  font-size: var(--font-size-12);
}

.label-edit__note {
  margin: 0;
  color: var(--muted);
  font-size: var(--font-size-12);
  line-height: 1.45;
}

.label-edit__buttons {
  display: flex;
  align-items: center;
  gap: 6px;
  padding-top: 8px;
  border-top: 1px solid var(--line);
}

.label-edit__space {
  flex: 1;
}

.label-edit__delete {
  border-color: transparent;
  background: transparent;
  color: var(--err);
}
</style>
