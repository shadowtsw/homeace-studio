<template>
  <p class="fill-list__say" data-fill-helper-hint>{{ text }}</p>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import { useBlueprintFillStore } from "@/stores/blueprintFillStore";
import { endsRunWithoutHelper } from "@/utils/blueprints/formulaValues";
import { helperUseOf } from "@/utils/blueprints/helperValues";

/**
 * Above the helpers for a value: what a helper does in its place, and for a number an action sends
 * what happens while the helper is out (0.18).
 */
const props = defineProps<{ ingredient: Ingredient }>();

const { t } = useI18n();
const fillStore = useBlueprintFillStore();

const text = computed(() => {
  const recipe = fillStore.session?.recipe;
  const isEnding = recipe && endsRunWithoutHelper({ recipe, ingredient: props.ingredient });
  const use = recipe && helperUseOf({ recipe, ingredient: props.ingredient });
  const isSensorToo = use?.domains.some((domain) => domain.endsWith("sensor"));
  const hint = isSensorToo
    ? t("blueprints.fill.list.helperSensorHint")
    : t("blueprints.fill.list.helperHint");

  return isEnding ? `${hint} ${t("blueprints.fill.list.helperOut")}` : hint;
});
</script>
