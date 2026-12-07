<template>
  <div ref="root" class="recipe-view">
    <aside class="recipe-view__card" :aria-label="t('blueprints.card.label')">
      <RecipeCard :recipe="recipe" :form="form" :marked="marked" :tone-of="toneOf" @pick="openTile">
        <template v-if="$slots.value" #value="{ ingredient }">
          <slot name="value" :ingredient="ingredient" />
        </template>
      </RecipeCard>
    </aside>
    <div class="recipe-view__flow">
      <FlowView
        :entity-id="flowId"
        :flow="displayFlow"
        :kind="recipe.domain"
        :is-loading="false"
        :has-error="false"
        :is-editable="false"
        :is-technical-details-visible="isTechnicalDetailsVisible"
        :catalog="catalog"
        :area-id="null"
        is-recipe
      />
    </div>

    <IngredientWindow
      v-if="tileWindow && windowIngredient"
      :key="tileWindow.key"
      :recipe="recipe"
      :ingredient="windowIngredient"
      :anchor="tileWindow.anchor"
      :place-count="markedPlaces.length"
      :place-index="placeIndex"
      :is-technical-details-visible="isTechnicalDetailsVisible"
      @step="step"
      @close="tileWindow = null"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, provide, ref, toRef } from "vue";
import { useI18n } from "vue-i18n";

import FlowView from "@/components/flow/FlowView.vue";
import { useRecipeFlow } from "@/composables/blueprints/useRecipeFlow";
import { buildForm } from "@/core/blueprints/formModel";
import { formInputsOf } from "@/core/blueprints/prefill";
import type { Ingredient, Recipe } from "@/core/blueprints/recipe";
import type { Raw } from "@/core/blueprints/tree";

import IngredientWindow from "./IngredientWindow.vue";
import RecipeCard from "./RecipeCard.vue";
import type { TileTone } from "./RecipeTile.vue";
import { RECIPE_MARKS } from "./recipeMarks";

/**
 * A recipe as one page (0.17 scene A2, owner 07.12.): the recipe card on the left, the flow on the
 * right. A tile marks its ingredient, opens its window and the flow jumps to its first place; a
 * place in the flow marks its ingredient and the card scrolls to its tile, without a window.
 */
const props = defineProps<{
  recipe: Recipe;
  /** Tells flows apart (switching closes a window). */
  flowId: string;
  isTechnicalDetailsVisible: boolean;
  /** Values while filling in or changing them; none while only looking. */
  values?: Raw;
  /** What a place shows while filling in; null keeps the ingredient's name. */
  valueText?: (key: string) => string | null;
  isOpen?: (key: string) => boolean;
  toneOf?: (key: string) => TileTone | null;
}>();

defineSlots<{
  value?: (props: { ingredient: Ingredient }) => unknown;
}>();

const { t } = useI18n();
const root = ref<HTMLElement | null>(null);
const marked = ref<string | null>(null);
/** The current place of the marked ingredient; -1 before one was picked. */
const placeIndex = ref(-1);
const tileWindow = ref<{ key: string; anchor: HTMLElement } | null>(null);

const { displayFlow, catalog, places } = useRecipeFlow(toRef(props, "recipe"));

const form = computed(() =>
  buildForm({
    inputs: formInputsOf(props.recipe.ingredients),
    sections: props.recipe.sections,
    values: props.values ?? {},
    home: { entities: [], devices: [], areaIds: [] },
  }),
);

const byKey = computed(() => new Map(props.recipe.ingredients.map((item) => [item.key, item])));
const windowIngredient = computed(() =>
  tileWindow.value ? (byKey.value.get(tileWindow.value.key) ?? null) : null,
);
const markedPlaces = computed(() => places.value.filter((place) => place.key === marked.value));
const currentBlock = computed(() => markedPlaces.value[placeIndex.value]?.blockId ?? null);

function scrollTo(selector: string): void {
  void nextTick(() => {
    root.value?.querySelector(selector)?.scrollIntoView({ block: "center", behavior: "smooth" });
  });
}

function showPlace(): void {
  if (currentBlock.value) scrollTo(`[data-block-id="${CSS.escape(currentBlock.value)}"]`);
}

/** A tile: mark it, open its window, the flow jumps to its first place. */
function openTile({ key, anchor }: { key: string; anchor: HTMLElement }): void {
  marked.value = key;
  placeIndex.value = markedPlaces.value.length > 0 ? 0 : -1;
  tileWindow.value = { key, anchor };
  showPlace();
}

/** A place in the flow: mark its ingredient, the card scrolls to its tile; no window. */
function pickPlace({ key, blockId }: { key: string; blockId: string }): void {
  marked.value = key;
  placeIndex.value = markedPlaces.value.findIndex((place) => place.blockId === blockId);
  tileWindow.value = null;
  scrollTo(`[data-tile="${CSS.escape(key)}"]`);
}

/** ▲ ▼ in the window: from place to place, round. */
function step(direction: number): void {
  const count = markedPlaces.value.length;
  if (count === 0) return;
  placeIndex.value = (placeIndex.value + direction + count) % count;
  showPlace();
}

provide(RECIPE_MARKS, {
  marked,
  currentBlock,
  pick: pickPlace,
  nameOf: (key) => byKey.value.get(key)?.name ?? key,
  valueText: (key) => props.valueText?.(key) ?? null,
  isOpen: (key) => props.isOpen?.(key) ?? false,
});

defineExpose({ mark: (key: string) => (marked.value = key) });
</script>

<style scoped>
.recipe-view {
  display: grid;
  grid-template-columns: minmax(260px, 2fr) minmax(0, 3fr);
  align-items: start;
  gap: 16px;
}

/* The card stays in view while the flow scrolls past it */
.recipe-view__card {
  position: sticky;
  top: 0;
  max-height: calc(100vh - 220px);
  overflow: auto;
}

.recipe-view__flow {
  min-width: 0;
}

@container blueprint-detail (max-width: 760px) {
  .recipe-view {
    grid-template-columns: minmax(0, 1fr);
  }

  .recipe-view__card {
    position: static;
    max-height: none;
  }
}
</style>
