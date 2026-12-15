<template>
  <component
    :is="isFilling ? 'div' : 'button'"
    ref="tile"
    :type="isFilling ? undefined : 'button'"
    class="recipe-tile"
    :class="[
      {
        'recipe-tile--need': isRequired,
        'recipe-tile--marked': isMarked,
        'recipe-tile--filling': isFilling,
        'recipe-tile--lifted': isLifted,
      },
      tone ? `recipe-tile--${tone}` : '',
    ]"
    :data-tile="ingredient.key"
    :aria-pressed="isFilling ? undefined : isMarked"
    @click="emit('pick', tile as HTMLElement)"
    @focusin="isFilling && !isMarked && emit('pick', tile as HTMLElement)"
  >
    <span class="recipe-tile__label">
      <span class="mdi" :class="FIELD_ICON[ingredient.field] ?? 'mdi-tune-variant'" />
      <span class="recipe-tile__name" :title="ingredient.name">{{ ingredient.name }}</span>
    </span>
    <span class="recipe-tile__value">
      <slot name="value">
        <template v-if="isRequired">{{ t(selectorWordKey(ingredient)) }}</template>
        <template v-else>{{ defaultText || t("blueprints.card.nothing") }}</template>
      </slot>
    </span>
    <span
      v-if="note"
      class="recipe-tile__desc"
      :class="{ 'recipe-tile__desc--warn': note.isWarning }"
      :title="note.text"
      >{{ note.text }}</span
    >
    <span v-else-if="ingredient.description" class="recipe-tile__desc">{{
      ingredient.description
    }}</span>
  </component>
</template>

<script setup lang="ts">
import { computed, inject, ref } from "vue";
import { useI18n } from "vue-i18n";

import { useDragSession } from "@/composables/dragDrop/useDragSession";
import { useFlowTexts } from "@/composables/texts/useFlowTexts";
import { INGREDIENT_ROLE, type Ingredient } from "@/core/blueprints/recipe";
import { useLookupsStore } from "@/stores/lookupsStore";
import { selectorWordKey, valueText } from "@/utils/blueprints/ingredientText";
import * as placeId from "@/utils/blueprints/placeId";

import { SLOT_STEPS } from "./recipeMarks";

/** How a tile is framed while filling in: a value missing, or one that does not fit. */
export type TileTone = "missing" | "wrong";

/** A line under the value while filling in, in place of the author's words. */
export type TileNote = { text: string; isWarning: boolean };

/** An icon per field kind, the way the flow view marks values. */
const FIELD_ICON: Record<string, string> = {
  thing: "mdi-devices",
  number: "mdi-numeric",
  boolean: "mdi-toggle-switch-outline",
  text: "mdi-format-text",
  select: "mdi-format-list-bulleted",
  time: "mdi-clock-outline",
  duration: "mdi-timer-outline",
  color: "mdi-palette-outline",
  formula: "mdi-function-variant",
  slot: "mdi-playlist-plus",
  yaml: "mdi-code-braces",
};

/** One ingredient as a tile: its name, what it takes or its default, the author's words. */
const props = defineProps<{
  ingredient: Ingredient;
  isMarked: boolean;
  tone: TileTone | null;
  /** Filling in: the tile holds inputs, so it is no button; a click or focus marks it. */
  isFilling?: boolean;
  note?: TileNote | null;
}>();

const emit = defineEmits<{ pick: [anchor: HTMLElement] }>();

const { t } = useI18n();
const lookups = useLookupsStore();
const flowTexts = useFlowTexts();
const tile = ref<HTMLElement | null>(null);
/** A tile being dragged stays pale at its place, like a row of the list (Fund 22). */
const session = useDragSession();
const isLifted = computed(() => session.lifted.value.has(placeId.ingredient(props.ingredient.key)));

const isRequired = computed(() => props.ingredient.role === INGREDIENT_ROLE.required);
/** The page's places for own steps (RecipeView), for what an empty one runs. */
const slots = inject(SLOT_STEPS, null);
const defaultText = computed(
  () =>
    slots?.defaultText?.(props.ingredient.key) ??
    valueText({
      ingredient: props.ingredient,
      value: props.ingredient.default,
      entityNames: lookups.entityNames,
      texts: flowTexts.value,
    }),
);
</script>

<style scoped>
.recipe-tile {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-content: start;
  gap: 3px;
  min-width: 0;
  padding: 8px 10px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--surface);
  color: var(--fg);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.recipe-tile:hover {
  background: var(--hover);
}

.recipe-tile--lifted,
.recipe-tile--lifted:hover {
  opacity: 0.4;
}

.recipe-tile--need {
  border-style: dashed;
  border-color: var(--line-strong);
}

.recipe-tile--missing {
  border-color: var(--warn);
}

.recipe-tile--wrong {
  border-style: solid;
  border-color: var(--warn);
}

.recipe-tile--marked,
.recipe-tile--marked:hover {
  border-style: solid;
  border-color: var(--accent);
  background: var(--accent-soft);
}

.recipe-tile__label {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  color: var(--muted);
  font-size: 12px;
  font-weight: 600;
}

/* A long name wraps inside the tile (Fund 24); the name never pushes the tile wider */
.recipe-tile__name {
  min-width: 0;
  overflow-wrap: anywhere;
}

.recipe-tile__value {
  min-width: 0;
  overflow-wrap: anywhere;
  font-size: 14px;
  font-weight: 600;
}

.recipe-tile--filling {
  cursor: default;
}

.recipe-tile__desc--warn {
  color: var(--warn);
}

.recipe-tile__desc {
  display: -webkit-box;
  overflow: hidden;
  color: var(--muted);
  font-size: 12px;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}
</style>
