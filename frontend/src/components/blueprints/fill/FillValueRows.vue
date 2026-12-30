<template>
  <!-- "Je nachdem" (D1): where a helper goes in as a formula, rows of conditions go too -->
  <button
    v-if="offers.conditional"
    type="button"
    class="pick-row fill-list__row"
    :class="{ 'fill-list__row--on': isConditional }"
    data-fill-conditional-row
    @click="conditionalStore.open(ingredient.key)"
  >
    <span class="pick-icon">
      <span class="mdi" :class="isConditional ? 'mdi-check' : 'mdi-call-split'" />
    </span>
    <span class="pick-main">
      <span class="pick-clip">{{ t("blueprints.conditional.listRow") }}</span>
      <span class="pick-sub">{{ t(`blueprints.conditional.example.${ingredient.field}`) }}</span>
    </span>
  </button>
  <!-- "Formel …" (0.18, Fund 161): the formula window of the flow -->
  <button
    v-if="offers.formula"
    type="button"
    class="pick-row fill-list__row"
    :class="{ 'fill-list__row--on': isFormula }"
    data-fill-formula-row
    @click="(event) => formulaStore.toggle(ingredient.key, event.currentTarget as HTMLElement)"
  >
    <span class="pick-icon">
      <span class="mdi" :class="isFormula ? 'mdi-check' : 'mdi-function-variant'" />
    </span>
    <span class="pick-main">
      <span class="pick-clip">{{ t("blueprints.formula.listRow") }}</span>
      <span class="pick-sub">{{ t(`blueprints.formula.example.${ingredient.field}`) }}</span>
    </span>
  </button>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import { useConditionalStore } from "@/stores/conditionalStore";
import { useFillFormulaStore } from "@/stores/fillFormulaStore";
import { canBeConditional, conditionalOf } from "@/utils/blueprints/conditionalValues";
import { canBeFormula, formulaOf } from "@/utils/blueprints/formulaValues";

/** The rows above the helpers in the list column: a value HA works out, in place of a fixed one. */
const props = defineProps<{ recipe: Recipe; ingredient: Ingredient; value: unknown }>();

const { t } = useI18n();
const conditionalStore = useConditionalStore();
const formulaStore = useFillFormulaStore();

const offers = computed(() => ({
  conditional: canBeConditional(props),
  formula: canBeFormula(props),
}));
const isConditional = computed(() => conditionalOf(props.value) !== null);
const isFormula = computed(
  () => formulaOf({ field: props.ingredient.field, value: props.value }) !== null,
);
</script>
