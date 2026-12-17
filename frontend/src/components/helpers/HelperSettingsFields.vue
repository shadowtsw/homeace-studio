<template>
  <!-- A schedule: the week editor; in the settings tab on its own, in the dialog under "Wochenplan" -->
  <template v-if="type === 'schedule'">
    <ScheduleEditor v-if="hasSections" v-model="week" :time-zone="timeZone" is-in-detail />
    <FormField v-else :label="t('schedule.panel.week')" is-group>
      <ScheduleEditor v-model="week" class="helper-settings__week" is-new />
    </FormField>
  </template>

  <p v-else-if="fields.length === 0 && type !== 'input_select'" class="helper-settings__none">
    {{ t("helper.fields.none") }}
  </p>

  <!-- In the settings tab sections like "Eigenschaften" (heading, card); flat in the dialog, which
       is the card itself. Short values share a row in pairs (docs/ui/layout.md → "Edit fields") -->
  <FormSection
    v-for="part in parts"
    :key="part.key"
    class="helper-settings__section"
    :class="{ 'helper-settings__section--flat': !hasSections }"
    :title="hasSections ? t(`helperSettings.sections.${part.key}`) : undefined"
    :is-flat="!hasSections"
  >
    <FormField
      v-for="field in part.fields"
      :key="field.key"
      v-slot="{ id, field: bound }"
      class="helper-settings__field"
      :label="t(`helper.fields.${field.label}`)"
      :is-required="isRequired(field.key)"
      is-half
    >
      <SelectField
        v-if="field.kind === 'choice'"
        :id="id"
        :model-value="String(settings[field.key] ?? '')"
        :class="{ 'is-invalid': isInvalid(field.key) }"
        :options="
          (field.choices ?? []).map((choice) => ({
            value: choice,
            label: t(`helper.choices.${choice}`),
          }))
        "
        :aria-invalid="isInvalid(field.key) || undefined"
        @update:model-value="(choice) => (settings[field.key] = choice)"
      />
      <span
        v-else-if="field.kind === 'toggle'"
        class="helper-settings__toggle"
        :class="{ 'is-invalid': isInvalid(field.key) }"
      >
        <!-- On/off is always a switch (docs/ui/layout.md → "Edit fields"); its hint beside it -->
        <SwitchToggle
          v-bind="bound"
          :model-value="settings[field.key] === true"
          :label="t(`helper.fields.${field.label}`)"
          :aria-invalid="isInvalid(field.key) || undefined"
          @update:model-value="(isOn) => (settings[field.key] = isOn)"
        />
        <span>{{ t(`helper.fields.${field.label}Hint`) }}</span>
      </span>
      <input
        v-else-if="field.kind === 'number'"
        v-bind="bound"
        :ref="(element) => remember(field.key, element)"
        v-model.number="settings[field.key]"
        class="field-input"
        :class="{ 'is-invalid': isInvalid(field.key), 'is-missing': isMissing(field.key) }"
        :aria-invalid="isInvalid(field.key) || isMissing(field.key) || undefined"
        type="number"
        :step="field.step ?? 'any'"
      />
      <input
        v-else
        v-bind="bound"
        v-model="settings[field.key]"
        class="field-input"
        :class="{ 'is-invalid': isInvalid(field.key) }"
        :aria-invalid="isInvalid(field.key) || undefined"
        :placeholder="field.placeholder"
      />
    </FormField>

    <FormField
      v-if="part.hasOptions"
      class="helper-settings__options"
      :label="t('helper.fields.options')"
      :is-required="isRequired('options')"
      is-group
    >
      <div v-for="(_, index) in options" :key="index" class="helper-settings__option">
        <input
          :ref="(element) => index === 0 && remember('options', element)"
          v-model="options[index]"
          class="field-input"
          :class="{
            'is-invalid': badOptions.includes(index),
            'is-missing': isMissing('options'),
          }"
          :aria-invalid="badOptions.includes(index) || isMissing('options') || undefined"
          :aria-required="isRequired('options') || undefined"
          :aria-label="t('helper.fields.options')"
        />
        <button
          class="icon-btn"
          :class="{ 'btn--dimmed': lastOption.isBlocked.value }"
          type="button"
          :aria-label="t('helper.fields.removeOption')"
          :aria-disabled="lastOption.isBlocked.value || undefined"
          :title="lastOption.reason.value ?? t('helper.fields.removeOption')"
          @click="lastOption.run(() => options.splice(index, 1))"
        >
          <span class="mdi mdi-delete-outline" />
        </button>
      </div>
      <MissingNote :labels="[]" :reason="lastOption.shown.value" data-blocked-reason />
      <button class="btn helper-settings__add" type="button" @click="options.push('')">
        <span class="mdi mdi-plus" /> {{ t("helper.fields.addOption") }}
      </button>
    </FormField>
  </FormSection>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import FormField from "@/components/common/FormField.vue";
import FormSection from "@/components/common/FormSection.vue";
import MissingNote from "@/components/common/MissingNote.vue";
import SelectField from "@/components/common/SelectField.vue";
import SwitchToggle from "@/components/common/SwitchToggle.vue";
import { useBlockedReason } from "@/composables/forms/useBlockedReason";
import type { HelperSettings, HelperType } from "@/constants/helpers";
import { emptyWeek, type HaScheduleWeek } from "@/core/schedules/scheduleFormat";
import { badOptionIndexes, REQUIRED_HELPER_SETTINGS } from "@/utils/helperSettings";

import ScheduleEditor from "./schedules/ScheduleEditor.vue";

/** A section of the settings tab, its heading under helperSettings.sections. */
type Section =
  "range" | "display" | "length" | "input" | "dateTime" | "counting" | "behavior" | "run";

type Field = {
  key: string;
  section: Section;
  /** Key under helper.fields in the locale files. */
  label: string;
  kind: "number" | "text" | "choice" | "toggle";
  choices?: string[];
  step?: number;
  placeholder?: string;
};

/** Which inputs each helper type needs; mirrors backend/src/helpers/helper-payload.ts. */
const FIELDS: Record<HelperType, Field[]> = {
  input_boolean: [],
  input_button: [],
  input_number: [
    { key: "min", section: "range", label: "min", kind: "number" },
    { key: "max", section: "range", label: "max", kind: "number" },
    { key: "step", section: "range", label: "step", kind: "number" },
    { key: "unitOfMeasurement", section: "display", label: "unit", kind: "text", placeholder: "%" },
    { key: "mode", section: "display", label: "mode", kind: "choice", choices: ["slider", "box"] },
  ],
  input_text: [
    { key: "min", section: "length", label: "textMin", kind: "number", step: 1 },
    { key: "max", section: "length", label: "textMax", kind: "number", step: 1 },
    {
      key: "mode",
      section: "input",
      label: "textMode",
      kind: "choice",
      choices: ["text", "password"],
    },
    { key: "pattern", section: "input", label: "pattern", kind: "text" },
  ],
  input_select: [],
  input_datetime: [
    { key: "hasDate", section: "dateTime", label: "hasDate", kind: "toggle" },
    { key: "hasTime", section: "dateTime", label: "hasTime", kind: "toggle" },
  ],
  counter: [
    { key: "initial", section: "counting", label: "initial", kind: "number", step: 1 },
    { key: "step", section: "counting", label: "step", kind: "number", step: 1 },
    { key: "minimum", section: "counting", label: "minimum", kind: "number", step: 1 },
    { key: "maximum", section: "counting", label: "maximum", kind: "number", step: 1 },
    { key: "restore", section: "behavior", label: "restore", kind: "toggle" },
  ],
  timer: [
    { key: "duration", section: "run", label: "duration", kind: "text", placeholder: "00:05:00" },
    { key: "restore", section: "run", label: "timerRestore", kind: "toggle" },
  ],
  // The week editor instead of fields (components/helpers/schedules)
  schedule: [],
};

const settings = defineModel<HelperSettings>({ required: true });

const props = defineProps<{
  type: HelperType;
  /** Fields to mark as wrong (red border, aria-invalid), e.g. ["min", "max"]. */
  invalidFields?: readonly string[];
  /** Required fields still empty after a click on save or create (warning frame). */
  missingFields?: readonly string[];
  /** Sections with heading and card (settings tab); flat without (the dialog). */
  hasSections?: boolean;
  /** A schedule: HA's time zone, for "now" in the week editor. */
  timeZone?: string | null;
}>();

const { t } = useI18n();

const fields = computed(() => FIELDS[props.type]);

/** A schedule's week, written back into the settings like every other field. */
const week = computed({
  get: (): HaScheduleWeek => (settings.value.week as HaScheduleWeek | undefined) ?? emptyWeek(),
  set: (value: HaScheduleWeek) => {
    settings.value.week = value;
  },
});

type Part = { key: Section | "choices" | "all"; fields: Field[]; hasOptions: boolean };

/** The fields by section, in their order; flat, one part with everything. */
const parts = computed((): Part[] => {
  const isSelect = props.type === "input_select";
  if (!props.hasSections) {
    const hasAny = fields.value.length > 0 || isSelect;
    return hasAny ? [{ key: "all", fields: fields.value, hasOptions: isSelect }] : [];
  }
  if (isSelect) return [{ key: "choices", fields: [], hasOptions: true }];

  const keys = [...new Set(fields.value.map((field) => field.section))];
  return keys.map((key) => ({
    key,
    fields: fields.value.filter((field) => field.section === key),
    hasOptions: false,
  }));
});

/** The options list of input_select, edited in place inside the settings object. */
const options = computed(() => {
  const value = settings.value.options;

  return Array.isArray(value) ? value : [];
});
/** The last option cannot go: its trash is dimmed, a click says why (Fund 19). */
const lastOption = useBlockedReason(() =>
  options.value.length <= 1 ? t("helper.fields.keepOneOption") : null,
);

/** Shown with "*": what Home Assistant needs for this type. */
function isRequired(key: string): boolean {
  return REQUIRED_HELPER_SETTINGS[props.type]?.includes(key) ?? false;
}

function isMissing(key: string): boolean {
  return props.missingFields?.includes(key) ?? false;
}

/** The inputs of the required fields, to put the cursor into the first empty one. */
const inputs = new Map<string, HTMLElement>();

function remember(key: string, element: unknown): void {
  if (element instanceof HTMLElement) inputs.set(key, element);
  else inputs.delete(key);
}

defineExpose({
  /** The input of a setting, e.g. "min", or the first option. */
  inputFor: (key: string): HTMLElement | null => inputs.get(key) ?? null,
});

function isInvalid(key: string): boolean {
  return props.invalidFields?.includes(key) ?? false;
}

/** Empty or doubled options, marked only while "options" is a field to mark. */
const badOptions = computed(() =>
  isInvalid("options") ? badOptionIndexes(options.value.map(String)) : [],
);
</script>

<style scoped>
.helper-settings__none {
  margin: 0;
  color: var(--muted);
  font-size: 13px;
}

.helper-settings__toggle {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 36px;
  color: var(--muted);
  font-size: 13px;
}

.helper-settings__option {
  display: flex;
  gap: 6px;
  width: 100%;
}

.helper-settings__add {
  justify-self: start;
}

.field-input.is-invalid,
.helper-settings__toggle.is-invalid {
  border-color: var(--err);
  box-shadow: 0 0 0 1px var(--err);
}

.helper-settings__toggle.is-invalid {
  border-radius: 8px;
  padding-inline: 6px;
}
</style>
