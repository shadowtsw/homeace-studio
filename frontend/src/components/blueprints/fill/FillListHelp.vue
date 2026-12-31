<template>
  <div class="fill-help">
    <span class="fill-help__expects">{{ expects }}</span>
    <p v-if="ingredient.description" :class="{ 'is-clamped': !isOpen }">
      {{ ingredient.description }}
    </p>
    <button
      v-if="ingredient.description.length > LONG_HELP"
      type="button"
      class="fill-help__more"
      @click="isOpen = !isOpen"
    >
      {{ isOpen ? t("blueprints.detail.less") : t("blueprints.detail.more") }}
    </button>
    <!-- A group is in the list because of its members, other than in HA's own picker (0.17.3) -->
    <p v-if="groupsFit" data-fill-groups-fit>{{ t("blueprints.fill.list.groupsFit") }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";

import { FIELD_KIND } from "@/core/blueprints/import/blueprintFormat";
import { isMultiple } from "@/core/blueprints/import/selectors";
import { own } from "@/core/blueprints/import/tree";
import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import { selectorWordKey } from "@/utils/blueprints/ingredientText";

/**
 * Over the list of the marked ingredient: what it asks for and its description, folded when long;
 * `groupsFit` adds that groups are listed when all their members fit.
 */
const props = defineProps<{ ingredient: Ingredient; groupsFit?: boolean }>();

const LONG_HELP = 160;
const { t } = useI18n();
/** The list puts a new one in for another ingredient (`:key`), so it starts folded. */
const isOpen = ref(false);

/** A choice says where its rows come from (Fund 204), anything else what it asks for. */
const expects = computed(() => {
  const { field, selector } = props.ingredient;
  if (field !== FIELD_KIND.select) return t(selectorWordKey(props.ingredient));
  const given = isMultiple(selector)
    ? t("blueprints.fill.list.choiceMany")
    : t("blueprints.fill.list.choiceOne");
  return own(selector.options, "custom_value") === true
    ? `${given}. ${t("blueprints.fill.list.choiceOwn")}`
    : given;
});
</script>

<style scoped>
.fill-help {
  display: grid;
  gap: 4px;
  margin: 0 6px 8px;
  color: var(--muted);
  font-size: var(--font-size-12-5);
}

.fill-help p {
  margin: 0;
  white-space: pre-line;
}

.fill-help p.is-clamped {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
}

.fill-help__expects {
  color: var(--fg);
  font-weight: 600;
}

.fill-help__more {
  justify-self: start;
  padding: 0;
  border: 0;
  background: none;
  color: var(--accent);
  font: inherit;
  cursor: pointer;
}
</style>
