<template>
  <p class="fill-list__say" data-fill-helper-hint>{{ text }}</p>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import { useBlueprintFillStore } from "@/stores/blueprintFillStore";
import { endsRunWithoutHelper, sendsWordWithoutHelper } from "@/utils/blueprints/formulaValues";
import { helperUseOf } from "@/utils/blueprints/helperValues";

/**
 * Above the helpers for a value: what a helper does in its place, and what happens while it is out,
 * for a number or a text an action sends (0.18).
 */
const props = defineProps<{ ingredient: Ingredient }>();

const { t } = useI18n();
const fillStore = useBlueprintFillStore();

const outage = computed(() => {
  const recipe = fillStore.session?.recipe;
  if (!recipe) return "";
  const place = { recipe, ingredient: props.ingredient };
  if (endsRunWithoutHelper(place)) return t("blueprints.fill.list.helperOut");
  return sendsWordWithoutHelper(place) ? t("blueprints.fill.list.helperWord") : "";
});

const text = computed(() => {
  const recipe = fillStore.session?.recipe;
  const use = recipe && helperUseOf({ recipe, ingredient: props.ingredient });
  const isSensorToo = use?.domains.some((domain) => domain.endsWith("sensor"));
  const hint = isSensorToo
    ? t("blueprints.fill.list.helperSensorHint")
    : t("blueprints.fill.list.helperHint");

  return [hint, outage.value].filter(Boolean).join(" ");
});
</script>
