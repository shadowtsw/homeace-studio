<template>
  <span class="fill-value">
    <FillWorkedOut
      v-if="isWorkedOut"
      v-bind="{ ingredient, names, helperId, conditional, canOpen }"
      :formula="formula ?? ''"
      :is-default="!isGiven"
      @clear="emit('update', undefined)"
    />

    <!-- A number, a switch, a text, a time or a duration is typed right in the tile -->
    <template v-else-if="ingredient.field === FIELD_KIND.number">
      <input
        class="field-input fill-value__input fill-value__input--short"
        type="number"
        :value="typeof shown === 'number' || typeof shown === 'string' ? shown : ''"
        :min="numberOption(ingredient, 'min')"
        :max="numberOption(ingredient, 'max')"
        :step="numberOption(ingredient, 'step') ?? 'any'"
        :aria-label="ingredient.name"
        :data-fill-input="ingredient.key"
        @input="onNumber"
      />
      <span v-if="unit" class="fill-value__unit" :title="unit">{{ unit }}</span>
    </template>

    <template v-else-if="ingredient.field === FIELD_KIND.boolean">
      <SwitchToggle
        :model-value="shown === true"
        :label="ingredient.name"
        :data-fill-input="ingredient.key"
        @update:model-value="(isOn) => emit('update', isOn)"
      />
      <span>{{ shown === true ? t("blueprints.fill.on") : t("blueprints.fill.off") }}</span>
    </template>

    <template v-else-if="ingredient.field === FIELD_KIND.time">
      <input
        class="field-input fill-value__input fill-value__input--short"
        type="time"
        step="1"
        :value="typeof shown === 'string' ? (clockTimeOf(shown) ?? '') : ''"
        :aria-label="ingredient.name"
        :data-fill-input="ingredient.key"
        @input="onText"
      />
    </template>

    <!-- A duration in words, a text over several lines, a formula: a click opens the flow's window -->
    <FillWindowValue
      v-else-if="windowEditor"
      v-bind="{ ingredient, value, text, placeholder, isGiven, isRequired }"
      :editor="windowEditor"
      @update="(next) => emit('update', next)"
    />

    <template v-else-if="isFreeText">
      <input
        class="field-input fill-value__input"
        :class="{ 'fill-value__input--code': ingredient.field !== FIELD_KIND.text }"
        :value="typeof shown === 'string' ? shown : ''"
        :aria-label="ingredient.name"
        :data-fill-input="ingredient.key"
        autocomplete="off"
        @input="onText"
        @focus="isTyping = true"
        @blur="isTyping = false"
      />
    </template>

    <!-- Things and choices come from the list column; the tile shows what was taken -->
    <template v-else>
      <FillValueName
        class="fill-value__text"
        :class="{ 'fill-value__text--none': !text }"
        v-bind="{ text, fullText, placeholder, sameNameId }"
      />
      <!-- Own steps leave one by one in the flow ("⋮" → Löschen), never all with one click -->
      <FillIconButton
        v-if="isGiven && ingredient.field !== FIELD_KIND.slot"
        icon="mdi-close"
        :label="t('blueprints.fill.clear', { name: ingredient.name })"
        @click.stop="emit('update', undefined)"
      />
    </template>
    <!-- A finished entry: a changed setting goes back to the blueprint's default (scene A4) -->
    <FillIconButton
      v-if="canReset && isTyped && isGiven && !isRequired && !isWorkedOut"
      icon="mdi-undo-variant"
      :label="t('blueprints.values.reset', { value: defaultText })"
      data-fill-reset
      @click.stop="emit('update', undefined)"
    />
  </span>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import SwitchToggle from "@/components/common/SwitchToggle.vue";
import { useFillDuration } from "@/composables/blueprints/useFillDuration";
import { useFillLongText } from "@/composables/blueprints/useFillLongText";
import { useFillFormula } from "@/composables/blueprints/useFillFormula";
import { useFillValueText } from "@/composables/blueprints/useFillValueText";
import { useTimeUnitWords } from "@/composables/texts/useTimeUnitWords";
import { FIELD_KIND } from "@/core/blueprints/import/blueprintFormat";
import { INGREDIENT_ROLE, type Ingredient } from "@/core/blueprints/recipe/recipe";
import { numberOption, unitOf } from "@/utils/blueprints/fillValues";
import { conditionalOf } from "@/utils/blueprints/conditionalValues";
import { clockTimeOf } from "@/utils/blueprints/formulaValues";
import { helperIdOf } from "@/utils/blueprints/helperValues";
import { isEmptyFor } from "@/core/blueprints/import/selectors";

import FillIconButton from "./FillIconButton.vue";
import FillValueName from "./FillValueName.vue";
import FillWindowValue from "./FillWindowValue.vue";
import FillWorkedOut from "./FillWorkedOut.vue";

/** The value line of a tile while filling in (0.17 scene A3, dummy version 74). */
const props = defineProps<{
  ingredient: Ingredient;
  /** The value given; undefined: none (HA takes the default). */
  value: unknown;
  /** Names of entities, devices and areas, for the things taken. */
  names: Record<string, string>;
  /** A finished entry: a set value can go back to the default. */
  canReset?: boolean;
}>();

const emit = defineEmits<{
  /** undefined: take the value away. */
  update: [value: unknown];
}>();

const { t } = useI18n();

const isRequired = computed(() => props.ingredient.role === INGREDIENT_ROLE.required);
const isGiven = computed(() => !isEmptyFor({ ...props.ingredient, value: props.value }));
/** What the field shows: the value, else the default. */
const shown = computed(() => (isGiven.value ? props.value : props.ingredient.default));
const { text, fullText, sameNameId, placeholder, defaultText } = useFillValueText({
  ingredient: () => props.ingredient,
  names: () => props.names,
  isGiven,
  isRequired,
  shown,
});
const unitWords = useTimeUnitWords();
const unit = computed(() => unitOf(props.ingredient, unitWords.value));
// Typed by hand in a text field it stays the field: no chip under the cursor
const helperId = computed((): string | null =>
  isTyping.value ? null : helperIdOf({ field: props.ingredient.field, value: props.value }),
);
const conditional = computed(() => conditionalOf(props.value));
const { durationEditor, isDurationText, isTyping } = useFillDuration({
  ingredient: () => props.ingredient,
  shown,
});
const longTextEditor = useFillLongText({ ingredient: () => props.ingredient, shown });
const windowEditor = computed(() => durationEditor.value ?? longTextEditor.value);
const { formula, canOpen } = useFillFormula({
  ingredient: () => props.ingredient,
  value: () => props.value,
  isGiven,
  isTyping,
});
/** HA works the value out: a helper, "Je nachdem" or a formula in place of a fixed one. */
const isWorkedOut = computed(
  () => helperId.value !== null || conditional.value !== null || formula.value !== null,
);
/** Typed as text: a text, a duration the fields cannot hold ("5 min", a formula). */
const isFreeText = computed(
  () => props.ingredient.field === FIELD_KIND.text || isDurationText.value,
);

/** Typed right in the tile; things and choices come from the list and are cleared with "×". */
const isTyped = computed(() => {
  const { number, boolean, time, duration, text, formula } = FIELD_KIND;
  const fields: string[] = [number, boolean, time, duration, text, formula];
  return fields.includes(props.ingredient.field);
});
function onNumber(event: Event): void {
  const raw = (event.target as HTMLInputElement).value;
  emit("update", raw === "" ? undefined : Number(raw));
}

function onText(event: Event): void {
  const raw = (event.target as HTMLInputElement).value;
  emit("update", raw === "" ? undefined : raw);
}
</script>

<style scoped>
.fill-value {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.fill-value__input {
  width: 100%;
  min-width: 0;
  height: 30px;
  font-size: var(--font-size-13-5);
}

/* The field gives way first (shrink 1000, down to 5.5em); the unit behind it never wraps */
.fill-value__input--short {
  flex: 0 1000 9em;
  width: auto;
  min-width: 5.5em;
}

.fill-value__input--code {
  font-family: var(--font-mono);
}

.fill-value__unit {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--muted);
  font-size: var(--font-size-12-5);
  font-weight: 400;
}

.fill-value__text {
  min-width: 0;
  overflow-wrap: anywhere;
}

.fill-value__text--none {
  color: var(--muted);
  font-weight: 400;
}
</style>
