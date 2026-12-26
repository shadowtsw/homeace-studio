<template>
  <span class="fill-value">
    <!-- A helper in place of the value, taken from the list like a thing; "×": a fixed one again -->
    <template v-if="helperId">
      <span class="mdi fill-value__icon" :class="helperIcon" />
      <span class="fill-value__text" :title="helperId" data-fill-helper>{{
        names[helperId] ?? helperId
      }}</span>
      <button
        type="button"
        class="fill-value__clear"
        :aria-label="t('blueprints.fill.fixedAgain')"
        :title="t('blueprints.fill.fixedAgain')"
        data-fill-fixed-again
        @click.stop="emit('update', undefined)"
      >
        <span class="mdi mdi-close" />
      </button>
    </template>

    <!-- "Je nachdem" (D1): the rows open again with a click; "×": a fixed value again -->
    <template v-else-if="conditional">
      <button
        type="button"
        class="fill-value__conditional"
        :title="t('blueprints.conditional.open')"
        data-fill-conditional
        @click="conditionalStore.open(ingredient.key)"
      >
        <span class="mdi mdi-call-split" />
        {{ t("blueprints.conditional.cases", { count: conditional.rows.length + 1 }) }}
      </button>
      <button
        type="button"
        class="fill-value__clear"
        :aria-label="t('blueprints.fill.fixedAgain')"
        :title="t('blueprints.fill.fixedAgain')"
        data-fill-fixed-again
        @click.stop="emit('update', undefined)"
      >
        <span class="mdi mdi-close" />
      </button>
    </template>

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
        :value="typeof shown === 'string' ? shown : ''"
        :aria-label="ingredient.name"
        :data-fill-input="ingredient.key"
        @input="onText"
      />
    </template>

    <!-- A duration: in words, a click opens the flow's fields (Fund 76); else as its text below -->
    <FillDuration
      v-else-if="durationEditor"
      v-bind="{ ingredient, value, text, placeholder, isGiven, isRequired }"
      :editor="durationEditor"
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
      <button
        v-if="isGiven && ingredient.field !== FIELD_KIND.slot"
        type="button"
        class="fill-value__clear"
        :aria-label="t('blueprints.fill.clear', { name: ingredient.name })"
        :title="t('blueprints.fill.clear', { name: ingredient.name })"
        @click.stop="emit('update', undefined)"
      >
        <span class="mdi mdi-close" />
      </button>
    </template>
    <!-- A finished entry: a changed setting goes back to the blueprint's default (scene A4) -->
    <button
      v-if="canReset && isTyped && isGiven && !isRequired && !helperId && !conditional"
      type="button"
      class="fill-value__clear"
      :aria-label="t('blueprints.values.reset', { value: defaultText })"
      :title="t('blueprints.values.reset', { value: defaultText })"
      data-fill-reset
      @click.stop="emit('update', undefined)"
    >
      <span class="mdi mdi-undo-variant" />
    </button>
  </span>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import SwitchToggle from "@/components/common/SwitchToggle.vue";
import { DOMAIN_ICON } from "@/constants/domainIcons";
import { useFillDuration } from "@/composables/blueprints/useFillDuration";
import { useFillValueText } from "@/composables/blueprints/useFillValueText";
import { useTimeUnitWords } from "@/composables/texts/useTimeUnitWords";
import { FIELD_KIND } from "@/core/blueprints/import/blueprintFormat";
import { INGREDIENT_ROLE, type Ingredient } from "@/core/blueprints/recipe/recipe";
import { numberOption, unitOf } from "@/utils/blueprints/fillValues";
import { useConditionalStore } from "@/stores/conditionalStore";
import { conditionalOf } from "@/utils/blueprints/conditionalValues";
import { helperIdOf } from "@/utils/blueprints/helperValues";
import { isEmptyFor } from "@/core/blueprints/import/selectors";

import FillDuration from "./FillDuration.vue";
import FillValueName from "./FillValueName.vue";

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
const conditionalStore = useConditionalStore();

const isRequired = computed(() => props.ingredient.role === INGREDIENT_ROLE.required);
const isGiven = computed(
  () => !isEmptyFor({ selector: props.ingredient.selector, value: props.value }),
);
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
const helperId = computed(() => helperIdOf({ field: props.ingredient.field, value: props.value }));
const conditional = computed(() => conditionalOf(props.value));
const helperIcon = computed(
  () => DOMAIN_ICON[helperId.value?.split(".")[0] ?? ""] ?? "mdi-shape-outline",
);
const { durationEditor, isDurationText, isTyping } = useFillDuration({
  ingredient: () => props.ingredient,
  shown,
});
/** Typed as text: a text, a formula, a duration the fields cannot hold ("5 min", a formula). */
const isFreeText = computed(() => {
  const { field } = props.ingredient;
  return field === FIELD_KIND.text || field === FIELD_KIND.formula || isDurationText.value;
});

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

.fill-value__icon {
  flex: none;
  color: var(--muted);
}

.fill-value__text {
  min-width: 0;
  overflow-wrap: anywhere;
}

.fill-value__text--none {
  color: var(--muted);
  font-weight: 400;
}

/* Like a chip in the flow: the value is the rows, a click opens them */
.fill-value__conditional {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  padding: 2px 9px;
  border: 1px solid var(--line-strong);
  border-radius: 999px;
  background: var(--surface-2);
  color: var(--fg);
  font: inherit;
  font-size: var(--font-size-13);
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
}

.fill-value__conditional:hover {
  border-color: var(--accent);
}

.fill-value__clear {
  display: grid;
  place-items: center;
  flex: none;
  width: 22px;
  height: 22px;
  margin-left: auto;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: none;
  color: var(--muted);
  cursor: pointer;
}

.fill-value__clear:hover {
  background: var(--hover);
  color: var(--fg);
}
</style>
