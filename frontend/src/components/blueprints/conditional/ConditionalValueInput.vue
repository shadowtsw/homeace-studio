<template>
  <span class="conditional-value">
    <span class="mdi mdi-arrow-right conditional-value__arrow" aria-hidden="true" />
    <template v-if="field === FIELD_KIND.boolean">
      <SwitchToggle
        :model-value="value === true"
        :label="label"
        data-conditional-value
        @update:model-value="(isOn) => emit('update', isOn)"
      />
      <span>{{ value === true ? t("blueprints.fill.on") : t("blueprints.fill.off") }}</span>
    </template>
    <textarea
      v-else-if="isOverLines"
      ref="input"
      class="field-input conditional-value__area"
      :class="{ 'is-missing': isMissing }"
      rows="2"
      :value="String(value)"
      :aria-label="label"
      :aria-invalid="isMissing || undefined"
      data-conditional-value
      @input="onInput"
    />
    <input
      v-else
      ref="input"
      class="field-input conditional-value__input"
      :class="{
        'is-missing': isMissing,
        'conditional-value__input--text': field === FIELD_KIND.text,
      }"
      :type="field === FIELD_KIND.number ? 'number' : field === FIELD_KIND.time ? 'time' : 'text'"
      :step="field === FIELD_KIND.time ? 1 : field === FIELD_KIND.number ? 'any' : undefined"
      :value="value === '' || typeof value === 'boolean' ? '' : String(value)"
      :aria-label="label"
      :aria-invalid="isMissing || undefined"
      autocomplete="off"
      data-conditional-value
      @input="onInput"
    />
    <span v-if="unit" class="conditional-value__unit">{{ unit }}</span>
  </span>
</template>

<script setup lang="ts">
import { useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

import SwitchToggle from "@/components/common/SwitchToggle.vue";
import { FIELD_KIND, type FieldKind } from "@/core/blueprints/import/blueprintFormat";
import type { DraftValue } from "@/utils/blueprints/conditionalValues";
import { hasLineBreak } from "@/utils/flow/lineBreak";

/** The value of one row of "Je nachdem" (or of "Sonst"), typed like the tile's own value. */
const props = defineProps<{
  field: FieldKind;
  value: DraftValue;
  unit: string;
  label: string;
  isMissing: boolean;
}>();

const emit = defineEmits<{ update: [value: DraftValue] }>();

const { t } = useI18n();
const input = useTemplateRef<HTMLInputElement | HTMLTextAreaElement>("input");
/** Asked once: the field must not turn into another one while its line breaks are typed. */
const isOverLines = hasLineBreak(props.value);

function onInput(event: Event): void {
  const raw = (event.target as HTMLInputElement | HTMLTextAreaElement).value;
  if (props.field !== FIELD_KIND.number) {
    emit("update", raw);
    return;
  }
  const number = Number(raw);
  emit("update", raw.trim() === "" || !Number.isFinite(number) ? "" : number);
}

defineExpose({ focus: () => input.value?.focus() });
</script>

<style scoped>
.conditional-value {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.conditional-value__arrow {
  color: var(--faint);
  font-size: var(--font-size-17);
}

.conditional-value__input {
  width: 6.5em;
  height: 30px;
  font-weight: 600;
}

.conditional-value__input--text {
  width: 12em;
}

.conditional-value__area {
  width: 18em;
  height: auto;
  padding: 6px 10px;
  resize: vertical;
  font-weight: 600;
}

.conditional-value__unit {
  color: var(--muted);
  font-size: var(--font-size-12-5);
}
</style>
