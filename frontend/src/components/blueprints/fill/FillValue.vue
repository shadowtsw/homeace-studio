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

    <template v-else-if="ingredient.field === FIELD_KIND.duration">
      <input
        class="field-input fill-value__input fill-value__input--short"
        :value="typed.shown('duration', durationText(shown))"
        placeholder="0:05:00"
        :aria-label="ingredient.name"
        :title="t('blueprints.fill.durationHint')"
        :data-fill-input="ingredient.key"
        @input="onDuration"
        @change="onDuration"
        @blur="typed.leave"
      />
      <span class="fill-value__unit">{{ t("blueprints.fill.durationUnit") }}</span>
    </template>

    <template
      v-else-if="ingredient.field === FIELD_KIND.text || ingredient.field === FIELD_KIND.formula"
    >
      <input
        class="field-input fill-value__input"
        :class="{ 'fill-value__input--code': ingredient.field === FIELD_KIND.formula }"
        :value="typeof shown === 'string' ? shown : ''"
        :aria-label="ingredient.name"
        :data-fill-input="ingredient.key"
        autocomplete="off"
        @input="onText"
      />
    </template>

    <!-- Things and choices come from the list column; the tile shows what was taken -->
    <template v-else>
      <span
        class="fill-value__text"
        :class="{ 'fill-value__text--none': !text }"
        :title="fullText || text || placeholder"
        >{{ text || placeholder }}</span
      >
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
import { computed, inject } from "vue";
import { useI18n } from "vue-i18n";

import SwitchToggle from "@/components/common/SwitchToggle.vue";
import { DOMAIN_ICON } from "@/constants/domainIcons";
import { useThingText } from "@/composables/blueprints/useThingText";
import { useTypedText } from "@/composables/forms/useTypedText";
import { useFlowTexts } from "@/composables/texts/useFlowTexts";
import { useTimeUnitWords } from "@/composables/texts/useTimeUnitWords";
import { FIELD_KIND } from "@/core/blueprints/import/blueprintFormat";
import { INGREDIENT_ROLE, type Ingredient } from "@/core/blueprints/recipe/recipe";
import {
  durationText,
  numberOption,
  parseDuration,
  selectOptions,
  unitOf,
} from "@/utils/blueprints/fillValues";
import { useConditionalStore } from "@/stores/conditionalStore";
import { conditionalOf } from "@/utils/blueprints/conditionalValues";
import { helperIdOf } from "@/utils/blueprints/helperValues";
import { isEmptyFor } from "@/core/blueprints/import/selectors";
import { selectorWordKey, valueText } from "@/utils/blueprints/ingredientText";
import { SLOT_STEPS } from "../recipe/recipeMarks";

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
const flowTexts = useFlowTexts();
const thingText = useThingText();
const typed = useTypedText();

const isRequired = computed(() => props.ingredient.role === INGREDIENT_ROLE.required);
const isGiven = computed(
  () => !isEmptyFor({ selector: props.ingredient.selector, value: props.value }),
);
/** The page's places for own steps (RecipeView), for what an empty one runs. */
const slots = inject(SLOT_STEPS, null);
/** What the field shows: the value, else the default. */
const shown = computed(() => (isGiven.value ? props.value : props.ingredient.default));
const unitWords = useTimeUnitWords();
const unit = computed(() => unitOf(props.ingredient, unitWords.value));
const helperId = computed(() => helperIdOf({ field: props.ingredient.field, value: props.value }));
const conditional = computed(() => conditionalOf(props.value));
const helperIcon = computed(
  () => DOMAIN_ICON[helperId.value?.split(".")[0] ?? ""] ?? "mdi-shape-outline",
);

const text = computed(() => {
  if (props.ingredient.field === FIELD_KIND.select && typeof shown.value === "string") {
    const option = selectOptions(props.ingredient).find((item) => item.value === shown.value);
    if (option) return option.label;
  }
  if (!isGiven.value && isRequired.value) return "";
  // A place left empty runs its default steps: say which (0.17-Fund 15, C)
  if (props.ingredient.field === FIELD_KIND.slot && !isGiven.value) {
    const left = slots?.defaultText?.(props.ingredient.key);
    if (left) return left;
  }
  if (props.ingredient.field === FIELD_KIND.thing && isGiven.value) {
    return thingText(shown.value);
  }
  return valueText({
    ingredient: props.ingredient,
    value: shown.value,
    entityNames: props.names,
    texts: flowTexts.value,
    ownSteps: (count) => t("blueprints.fill.ownSteps", { count }, count),
    yamlLines: (count) => t("blueprints.fill.yamlLines", { count }, count),
  });
});

/** The hint on hovering: all names of a thing tile, where the tile shows two and "+ 2" (Fund 60). */
const fullText = computed(() =>
  props.ingredient.field === FIELD_KIND.thing && isGiven.value ? thingText(shown.value, true) : "",
);

const placeholder = computed(() =>
  isRequired.value ? t("blueprints.fill.missing") : t(selectorWordKey(props.ingredient)),
);

/** Typed right in the tile; things and choices come from the list and are cleared with "×". */
const isTyped = computed(() => {
  const { number, boolean, time, duration, text, formula } = FIELD_KIND;
  const fields: string[] = [number, boolean, time, duration, text, formula];
  return fields.includes(props.ingredient.field);
});
const defaultText = computed(() =>
  valueText({
    ingredient: props.ingredient,
    value: props.ingredient.default,
    entityNames: props.names,
    texts: flowTexts.value,
  }),
);

function onNumber(event: Event): void {
  const raw = (event.target as HTMLInputElement).value;
  emit("update", raw === "" ? undefined : Number(raw));
}

function onText(event: Event): void {
  const raw = (event.target as HTMLInputElement).value;
  emit("update", raw === "" ? undefined : raw);
}

/** With every key; one HomeAce cannot read ("0:") stays as typed once left, so the tile warns. */
function onDuration(event: Event): void {
  const { text: raw } = typed.type({ field: "duration", kept: durationText(shown.value), event });
  const value = raw.trim() === "" ? undefined : (parseDuration(raw) ?? raw);
  if (typeof value !== "string" || event.type === "change") emit("update", value);
  if (event.type === "change") typed.leave();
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
  font-size: 13.5px;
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
  font-size: 12.5px;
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
  font-size: 13px;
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
