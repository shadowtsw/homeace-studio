<template>
  <p v-if="isEmpty" class="card-nothing-to-fill" data-nothing-to-fill>
    {{ hasIngredients ? t("blueprints.card.nothingVisible") : t("blueprints.card.nothingToFill") }}
  </p>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import type { FormModel } from "@/core/blueprints/form/formModel";
import type { Recipe } from "@/core/blueprints/recipe/recipe";

/**
 * A blueprint with nothing to fill in, on the recipe card and in the list column (Fund 7 of the
 * review): none at all, or all of them hidden for now (`visible`). A plain line like "Hier passt
 * nichts." in the list. An own blueprint being edited shows its drop places instead.
 */
const props = defineProps<{
  recipe: Recipe;
  form: FormModel;
  isAuthoring?: boolean;
}>();
const { t } = useI18n();

const isEmpty = computed(
  () =>
    !props.isAuthoring &&
    props.form.need.length === 0 &&
    props.form.plug.length === 0 &&
    props.form.settings.every((section) => section.fields.length === 0),
);
/** False: the blueprint has inputs, but none is visible at the moment. */
const hasIngredients = computed(() => props.recipe.ingredients.length > 0);
</script>

<style scoped>
.card-nothing-to-fill {
  margin: 8px 6px;
  color: var(--muted);
  font-size: var(--font-size-13);
}
</style>
