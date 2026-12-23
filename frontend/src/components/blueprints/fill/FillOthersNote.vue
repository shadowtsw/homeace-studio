<template>
  <div class="pick-group fill-list__group">{{ t("blueprints.fill.list.others") }}</div>
  <!-- Why the rows under that heading are there (0.17-Fund 44) -->
  <p class="fill-list__say" data-fill-others-why>{{ why }}</p>
  <!-- A group is among them because of a member (0.17.3) -->
  <p v-if="groupsMisfit" class="fill-list__say" data-fill-others-groups>
    {{ t("blueprints.fill.list.groupsMisfit") }}
  </p>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { isMultiple } from "@/core/blueprints/import/selectors";
import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import { thingWordKey } from "@/utils/blueprints/ingredientText";

/**
 * What the field asks for ("ein Bewegungsmelder", "Lampen"), and that HA does not list these so. Where
 * only "Entität" or "Gerät" would be left to say, just the second half (Session 108, finding 9).
 * `groupsMisfit` adds that a group is listed here when not all its members fit.
 */
const props = defineProps<{ ingredient: Ingredient; groupsMisfit?: boolean }>();

const { t } = useI18n();
const why = computed(() => {
  const key = thingWordKey(props.ingredient);
  if (key === null) return t("blueprints.fill.list.othersWhyPlain");
  const text = isMultiple(props.ingredient.selector) ? "othersWhyMany" : "othersWhy";

  return t(`blueprints.fill.list.${text}`, { word: t(key) });
});
</script>
