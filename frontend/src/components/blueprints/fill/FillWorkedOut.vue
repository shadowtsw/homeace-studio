<template>
  <!-- A helper in place of the value, taken from the list like a thing -->
  <template v-if="helperId">
    <span class="mdi fill-worked-out__icon" :class="helperIcon" />
    <span class="fill-worked-out__text" :title="helperId" data-fill-helper>{{
      names[helperId] ?? helperId
    }}</span>
  </template>
  <!-- "Je nachdem" (D1): the rows open again with a click -->
  <FillValueButton
    v-else-if="conditional"
    icon="mdi-call-split"
    :title="t('blueprints.conditional.open')"
    data-fill-conditional
    @click="conditionalStore.open(ingredient.key)"
  >
    {{ t("blueprints.conditional.cases", { count: conditional.rows.length + 1 }) }}
  </FillValueButton>
  <!-- A formula (0.18, Fund 161): a click opens its window; quiet while it is the default -->
  <FillValueButton
    v-else-if="canOpen"
    icon="mdi-function-variant"
    is-code
    :is-default="isDefault"
    :title="formula"
    :aria-label="t('blueprints.formula.open', { name: ingredient.name, formula })"
    data-fill-formula
    @click="openFormula"
  >
    {{ formula }}
  </FillValueButton>
  <!-- One where HA takes none: shown as it is, not opened -->
  <code
    v-else
    class="fill-worked-out__code"
    :class="{ 'fill-worked-out__code--default': isDefault }"
    :title="formula"
    data-fill-formula-text
    >{{ formula }}</code
  >
  <FillIconButton
    v-if="!isDefault"
    icon="mdi-close"
    :label="clearLabel"
    data-fill-fixed-again
    @click.stop="emit('clear')"
  />
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { DOMAIN_ICON } from "@/constants/domainIcons";
import type { SimpleConditional } from "@/core/blueprints/form/conditional";
import { FIELD_KIND } from "@/core/blueprints/import/blueprintFormat";
import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import { useConditionalStore } from "@/stores/conditionalStore";
import { useFillFormulaStore } from "@/stores/fillFormulaStore";

import FillIconButton from "./FillIconButton.vue";
import FillValueButton from "./FillValueButton.vue";

/** A tile's value HA works out: a helper, "Je nachdem" or a formula; "×" is a fixed value again. */
const props = defineProps<{
  ingredient: Ingredient;
  /** Names of entities, for the helper. */
  names: Record<string, string>;
  helperId: string | null;
  conditional: SimpleConditional | null;
  /** The formula as it is written. */
  formula: string;
  /** The formula window takes it (`useFillFormula`). */
  canOpen: boolean;
  /** Nothing is given: the formula is the blueprint's default, there is nothing to take away. */
  isDefault: boolean;
}>();

const emit = defineEmits<{ clear: [] }>();

const { t } = useI18n();
const conditionalStore = useConditionalStore();
const formulaStore = useFillFormulaStore();

const helperIcon = computed(
  () => DOMAIN_ICON[props.helperId?.split(".")[0] ?? ""] ?? "mdi-shape-outline",
);

/** A text with a formula in it goes as a whole: no "fixed value" is left behind (review 328). */
const clearLabel = computed(() => {
  const isText = props.ingredient.field === FIELD_KIND.text;
  const isFormula = !props.helperId && !props.conditional;

  return t(isText && isFormula ? "blueprints.fill.removeFormula" : "blueprints.fill.fixedAgain");
});

function openFormula(event: MouseEvent): void {
  formulaStore.toggle(props.ingredient.key, event.currentTarget as HTMLElement);
}
</script>

<style scoped>
.fill-worked-out__icon {
  flex: none;
  color: var(--muted);
}

.fill-worked-out__text,
.fill-worked-out__code {
  min-width: 0;
  overflow-wrap: anywhere;
}

.fill-worked-out__code {
  font-family: var(--font-mono);
  font-size: var(--font-size-12);
}

.fill-worked-out__code--default {
  color: var(--muted);
}
</style>
