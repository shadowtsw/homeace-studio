<template>
  <div class="fill-help">
    <span class="fill-help__expects">{{ t(selectorWordKey(ingredient)) }}</span>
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
  </div>
</template>

<script setup lang="ts">
import { ref } from "vue";
import { useI18n } from "vue-i18n";

import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import { selectorWordKey } from "@/utils/blueprints/ingredientText";

/** Over the list of the marked ingredient: what it asks for and its description, folded when long. */
defineProps<{ ingredient: Ingredient }>();

const LONG_HELP = 160;
const { t } = useI18n();
/** The list puts a new one in for another ingredient (`:key`), so it starts folded. */
const isOpen = ref(false);
</script>

<style scoped>
.fill-help {
  display: grid;
  gap: 4px;
  margin: 0 6px 8px;
  color: var(--muted);
  font-size: 12.5px;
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
