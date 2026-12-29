<template>
  <FormField
    v-slot="{ field }"
    :label="t('helperValue.newValue')"
    :hint="hint"
    :problem="problem"
    :is-group="current.kind === 'input_datetime'"
    is-problem-reserved
  >
    <div v-if="current.kind === 'input_datetime'" class="helper-value-field">
      <input
        v-if="current.hasDate"
        class="field-input helper-value-field__moment"
        type="date"
        :aria-label="t('helperValue.date')"
        :value="draft.date ?? current.date ?? ''"
        data-helper-input="date"
        @input="type('date', $event)"
      />
      <input
        v-if="current.hasTime"
        class="field-input helper-value-field__moment"
        type="time"
        :aria-label="t('helperValue.time')"
        :value="draft.time ?? shownTime(current.time)"
        data-helper-input="time"
        @input="type('time', $event)"
      />
    </div>
    <div v-else class="helper-value-field">
      <input
        v-bind="field"
        class="field-input"
        :class="isText ? 'helper-value-field__text' : 'helper-value-field__number'"
        :type="inputType"
        :inputmode="isText ? undefined : 'decimal'"
        :step="stepOf"
        :min="numberLimits?.min ?? undefined"
        :max="numberLimits?.max ?? undefined"
        :autocomplete="isSecret ? 'new-password' : 'off'"
        :value="shownValue(current, draft)"
        data-helper-input="value"
        @input="type('value', $event)"
      />
      <b v-if="current.kind === 'input_number' && current.unit">{{ current.unit }}</b>
      <button
        v-if="isSecret"
        type="button"
        class="icon-btn"
        :aria-label="eyeLabel"
        :title="eyeLabel"
        :aria-pressed="isRevealed"
        @click="isRevealed = !isRevealed"
      >
        <span class="mdi" :class="isRevealed ? 'mdi-eye-off-outline' : 'mdi-eye-outline'" />
      </button>
    </div>
  </FormField>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import FormField from "@/components/common/FormField.vue";
import { useValueHint } from "@/composables/helpers/useValueHint";
import {
  shownTime,
  shownValue,
  type HelperValueDraft,
  type TypedHelperValue,
} from "@/utils/helpers/helperValueForm";

/** "Neuer Wert": the field of the kind, with its limits below. */
const props = defineProps<{
  current: TypedHelperValue;
  problem?: string;
}>();

const draft = defineModel<HelperValueDraft>("draft", { required: true });
const isRevealed = defineModel<boolean>("isRevealed", { required: true });

const { t } = useI18n();
const hintOf = useValueHint();

const isText = computed(() => props.current.kind === "input_text");
const isSecret = computed(() => props.current.kind === "input_text" && props.current.isSecret);
const inputType = computed(() => {
  if (!isText.value) return "number";
  return isSecret.value && !isRevealed.value ? "password" : "text";
});
const numberLimits = computed(() =>
  props.current.kind === "input_number" || props.current.kind === "counter" ? props.current : null,
);
const stepOf = computed(() => numberLimits.value?.step ?? undefined);
const hint = computed(() => hintOf({ current: props.current, draft: draft.value }));
const eyeLabel = computed(() =>
  isRevealed.value ? t("helperValue.hideText") : t("helperValue.showText"),
);

function type(key: keyof HelperValueDraft, event: Event): void {
  const input = event.target as HTMLInputElement;
  const next: HelperValueDraft = { ...draft.value, [key]: input.value };
  // A number field hands out "" for "-": without this it would count as nothing typed
  if (key === "value" && !isText.value) {
    if (input.validity.badInput) next.isUnreadable = true;
    else delete next.isUnreadable;
  }
  draft.value = next;
}
</script>

<style scoped>
.helper-value-field {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.helper-value-field__text {
  flex: 1 1 200px;
  width: auto;
  min-width: 0;
}

.helper-value-field__number {
  width: 140px;
}

.helper-value-field__moment {
  width: auto;
  min-width: 0;
}
</style>
