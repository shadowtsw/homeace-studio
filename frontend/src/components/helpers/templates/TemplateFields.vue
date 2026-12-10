<template>
  <div class="template-fields">
    <!-- HA's "Zustand": the formula window's editor with "Ergebnis jetzt" (0.17 #7) -->
    <FormSection :title="words.field('state', t('templateHelper.state'))" :is-flat="isFlat">
      <FormulaEditor
        class="template-fields__formula"
        :model-value="modelValue.state"
        :is-technical-details-visible="isTechnicalDetailsVisible"
        data-template-state
        @update:model-value="(state: string) => change({ state })"
      />
      <p v-if="stateProblem" class="field-problem template-fields__wide" data-template-problem>
        {{ stateProblem }}
      </p>
    </FormSection>

    <!-- "Darstellung" in a card of its own (Leitstand 08.12.): classes in one row, the unit below -->
    <FormSection :title="t('templateHelper.display')" :is-flat="isFlat" data-template-display>
      <FormField
        v-slot="{ id }"
        :label="words.field('device_class', t('templateHelper.deviceClass'))"
        :is-half="kind === 'sensor'"
        :hint="isLocked('deviceClass') ? t('templateHelper.lockedInHa') : undefined"
        :problem="
          isShown('deviceClassUnknown')
            ? t('templateHelper.problems.deviceClassUnknown')
            : undefined
        "
      >
        <LockedField
          v-if="isLocked('deviceClass')"
          :id="id"
          :text="labelOf(deviceClassOptions, modelValue.deviceClass)"
          data-template-device-class
        />
        <SelectField
          v-else
          :id="id"
          :model-value="modelValue.deviceClass ?? NONE"
          :options="deviceClassOptions"
          data-template-device-class
          @update:model-value="chooseDeviceClass"
        />
      </FormField>

      <template v-if="kind === 'sensor'">
        <FormField
          v-slot="{ id }"
          :label="words.field('state_class', t('templateHelper.stateClass'))"
          is-half
          :hint="isLocked('stateClass') ? t('templateHelper.lockedInHa') : undefined"
          :problem="
            isShown('stateClassNotAllowed')
              ? t('templateHelper.problems.stateClassNotAllowed')
              : undefined
          "
        >
          <LockedField
            v-if="isLocked('stateClass')"
            :id="id"
            :text="labelOf(stateClassOptions, modelValue.stateClass)"
            data-template-state-class
          />
          <SelectField
            v-else
            :id="id"
            :model-value="modelValue.stateClass ?? NONE"
            :options="stateClassOptions"
            :disabled="stateClassOptions.length === 1"
            data-template-state-class
            @update:model-value="(value: string) => change({ stateClass: value || null })"
          />
        </FormField>

        <FormField
          v-slot="{ id }"
          :label="words.field('unit_of_measurement', t('templateHelper.unit'))"
          :hint="unitHint"
          :problem="unitProblem"
        >
          <LockedField
            v-if="isLocked('unit')"
            :id="id"
            :text="modelValue.unit ?? t('templateHelper.noUnit')"
            data-template-unit
          />
          <SelectField
            v-else-if="unitChoices"
            :id="id"
            :model-value="modelValue.unit ?? NONE"
            :options="unitOptions"
            :disabled="unitOptions.length === 1"
            data-template-unit
            @update:model-value="(value: string) => change({ unit: value || null })"
          />
          <TextSuggestField
            v-else
            :model-value="modelValue.unit ?? ''"
            :suggestions="KNOWN_UNITS"
            :label="words.field('unit_of_measurement', t('templateHelper.unit'))"
            :placeholder="t('templateHelper.unitPlaceholder')"
            :maxlength="MAX_UNIT_LENGTH"
            data-template-unit
            @update:model-value="(value: string) => change({ unit: value.trim() ? value : null })"
          />
        </FormField>
      </template>
    </FormSection>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import FormField from "@/components/common/FormField.vue";
import FormSection from "@/components/common/FormSection.vue";
import LockedField from "@/components/common/LockedField.vue";
import SelectField from "@/components/common/SelectField.vue";
import TextSuggestField from "@/components/common/TextSuggestField.vue";
import FormulaEditor from "@/components/flow/FormulaEditor.vue";
import { useTemplateWords } from "@/composables/templates/useTemplateWords";
import type {
  EditableTemplateKind,
  LockableSetting,
  TemplateSettings,
} from "@/constants/templateHelpers";
import {
  BINARY_SENSOR_DEVICE_CLASSES,
  SENSOR_DEVICE_CLASSES,
  unitsFor,
} from "@/core/sensors/sensorClasses";
import { TEMPLATE_MAX_LENGTH, TEMPLATE_UNIT_MAX_LENGTH } from "@/core/sensors/templateCheck";
import {
  fitToDeviceClass,
  KNOWN_UNITS,
  stateClassChoices,
  templateProblem,
  type TemplateProblem,
} from "@/utils/templates/templateSettings";

/** "Keine" in a choice; the backend gets null. */
const NONE = "";
/** The backend's limit, one check for both (core `templateCheck`). */
const MAX_UNIT_LENGTH = TEMPLATE_UNIT_MAX_LENGTH;

/**
 * The fields of a sensor or binary sensor template helper (0.17 K4): HA's "Zustand" in the formula
 * editor with its live result, and "Darstellung" (device class, state class, unit) filtered like HA's
 * own form. HA's words where HA has them. Used by the settings tab and by "Neuen Helfer anlegen".
 */
const props = defineProps<{
  modelValue: TemplateSettings;
  kind: EditableTemplateKind;
  isTechnicalDetailsVisible: boolean;
  /** In a dialog: the dialog is the card. */
  isFlat?: boolean;
  /** Problems are named after a click on save, like empty required fields. */
  isProblemShown?: boolean;
  /**
   * Settings this HA version does not let change after creating (binary sensor's device class
   * before HA 2026.5): shown locked with the reason, like the area of an entity named like its
   * device.
   */
  lockedSettings?: readonly LockableSetting[];
}>();

const emit = defineEmits<{ "update:modelValue": [settings: TemplateSettings] }>();

const { t, locale } = useI18n();
const words = useTemplateWords();

const problem = computed(() => templateProblem({ kind: props.kind, settings: props.modelValue }));
const isShown = (which: TemplateProblem): boolean =>
  problem.value === which && props.isProblemShown === true;

const isLocked = (setting: LockableSetting): boolean =>
  props.lockedSettings?.includes(setting) === true;
/** The shown word of a value in a choice; "Keine" for none. */
const labelOf = (options: { value: string; label: string }[], value: string | null | undefined) =>
  options.find((option) => option.value === (value ?? NONE))?.label ?? value ?? "";

function change(part: Partial<TemplateSettings>): void {
  emit("update:modelValue", { ...props.modelValue, ...part });
}

function chooseDeviceClass(value: string): void {
  const settings = { ...props.modelValue, deviceClass: value || null };
  emit("update:modelValue", fitToDeviceClass({ kind: props.kind, settings }));
}

const byLabel = (first: { label: string }, second: { label: string }): number =>
  first.label.localeCompare(second.label, locale.value);

const deviceClassOptions = computed(() => {
  const classes = props.kind === "sensor" ? SENSOR_DEVICE_CLASSES : BINARY_SENSOR_DEVICE_CLASSES;
  const options = classes
    .map((value) => ({ value: value as string, label: words.deviceClass(props.kind, value) }))
    .sort(byLabel);

  return [{ value: NONE, label: t("templateHelper.none") }, ...options];
});

const stateClassOptions = computed(() => [
  { value: NONE, label: t("templateHelper.none") },
  ...stateClassChoices(props.modelValue.deviceClass).map((value) => ({
    value,
    label: words.stateClass(value),
  })),
]);

/** The units the device class allows; null when HA takes any unit. */
const unitChoices = computed(() => unitsFor(props.modelValue.deviceClass));
const unitOptions = computed(() =>
  (unitChoices.value ?? []).map((unit) => ({
    value: unit ?? NONE,
    label: unit ?? t("templateHelper.noUnit"),
  })),
);

const unitHint = computed((): string | undefined => {
  if (isLocked("unit")) return t("templateHelper.lockedInHa");
  return unitChoices.value ? undefined : t("templateHelper.unitFree");
});

/** The formula is empty or too long (core `TEMPLATE_MAX_LENGTH`, the same as "Ergebnis jetzt"). */
const stateProblem = computed((): string | undefined => {
  if (isShown("stateEmpty")) return t("templateHelper.problems.stateEmpty");
  if (isShown("stateTooLong")) {
    return t("templateHelper.problems.stateTooLong", {
      max: TEMPLATE_MAX_LENGTH.toLocaleString(locale.value),
    });
  }
  return undefined;
});
const unitProblem = computed((): string | undefined => {
  if (isShown("unitFormat")) {
    return t("templateHelper.problems.unitFormat", { max: TEMPLATE_UNIT_MAX_LENGTH });
  }
  if (isShown("unitMissing")) return t("templateHelper.problems.unitMissing");
  if (isShown("unitNotAllowed")) return t("templateHelper.problems.unitNotAllowed");
  return undefined;
});
</script>

<style scoped>
.template-fields {
  display: grid;
  gap: 24px;
}

/* The editor and its result take the whole row of the card's grid */
.template-fields__formula,
.template-fields__wide {
  grid-column: 1 / -1;
}
</style>
