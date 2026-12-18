<template>
  <div class="pick-group fill-list__group">{{ t("blueprints.fill.list.others") }}</div>
  <!-- Why the rows under that heading are there (0.17-Fund 44) -->
  <p class="fill-list__say" data-fill-others-why>
    {{
      t(isMany ? "blueprints.fill.list.othersWhyMany" : "blueprints.fill.list.othersWhy", { word })
    }}
  </p>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { isMultiple } from "@/core/blueprints/import/selectors";
import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import { selectorWordKey } from "@/utils/blueprints/ingredientText";

/** What the field asks for ("ein Bewegungsmelder", "Lampen"), and that HA does not list these so. */
const props = defineProps<{ ingredient: Ingredient }>();

const { t } = useI18n();
const word = computed(() => t(selectorWordKey(props.ingredient)));
const isMany = computed(() => isMultiple(props.ingredient.selector));
</script>
