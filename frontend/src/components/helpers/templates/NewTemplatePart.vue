<template>
  <FormField :label="t('templateHelper.kind')" :hint="t('templateHelper.kindsLater')" is-group>
    <SegmentedControl
      :model-value="template.kind"
      :options="kinds"
      :label="t('templateHelper.kind')"
      is-fill
      data-template-kind-choice
      @update:model-value="chooseKind"
    />
  </FormField>
  <TemplateFields
    v-model="template.settings"
    :kind="template.kind"
    :is-technical-details-visible="isTechnicalDetailsVisible"
    :is-problem-shown="isProblemShown"
    is-flat
  />
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";

import FormField from "@/components/common/FormField.vue";
import SegmentedControl from "@/components/common/SegmentedControl.vue";
import {
  emptyTemplateSettings,
  type EditableTemplateKind,
  type TemplateSettings,
} from "@/constants/templateHelpers";
import type { SegmentedOption } from "@/types/segmented";

import TemplateFields from "./TemplateFields.vue";

/**
 * "Template" in "Neuen Helfer anlegen" (0.17 K4): the kind (sensor or binary sensor) and its
 * fields. Part of `NewHelperDialog`, which keeps the draft and names the kinds in HA's words.
 */
defineProps<{
  kinds: SegmentedOption<EditableTemplateKind>[];
  isTechnicalDetailsVisible: boolean;
  /** Wrong values are named after a click on "Anlegen". */
  isProblemShown: boolean;
}>();

const template = defineModel<{ kind: EditableTemplateKind; settings: TemplateSettings }>({
  required: true,
});

const { t } = useI18n();

/** The formula stays; "Darstellung" starts over, because the classes differ per kind. */
function chooseKind(kind: EditableTemplateKind): void {
  const { state } = template.value.settings;
  template.value = { kind, settings: { ...emptyTemplateSettings(kind), state } };
}
</script>
