<template>
  <div class="pick-group fill-list__group">{{ t("blueprints.fill.list.others") }}</div>
  <!-- Why the rows under that heading are there (0.17-Fund 44) -->
  <p class="fill-list__say" data-fill-others-why>{{ why }}</p>
  <!-- A group is among them because of a member (0.17.3) -->
  <p v-if="groups?.misfit" class="fill-list__say" data-fill-others-groups>
    {{ t("blueprints.fill.list.groupsMisfit") }}
  </p>
  <!-- Or because nothing is left in it: the sentence above would not be true of it -->
  <p v-if="groups?.empty" class="fill-list__say" data-fill-others-empty-groups>
    {{ t("blueprints.fill.list.groupsEmpty") }}
  </p>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { isMultiple } from "@/core/blueprints/import/selectors";
import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import type { GroupNotes } from "@/utils/blueprints/groupNotes";
import { thingWordKey } from "@/utils/blueprints/ingredientText";

/**
 * What the field asks for ("ein Bewegungsmelder", "Lampen"), and that HA does not list these so. Where
 * only "Entität" or "Gerät" would be left to say, just the second half (Session 108, finding 9).
 * `groups` adds why a group is listed here: not all its members fit (`misfit`), or it has none
 * that HA runs (`empty`).
 */
const props = defineProps<{ ingredient: Ingredient; groups?: GroupNotes }>();

const { t } = useI18n();
const why = computed(() => {
  const key = thingWordKey(props.ingredient);
  if (key === null) return t("blueprints.fill.list.othersWhyPlain");
  const text = isMultiple(props.ingredient.selector) ? "othersWhyMany" : "othersWhy";

  return t(`blueprints.fill.list.${text}`, { word: t(key) });
});
</script>
