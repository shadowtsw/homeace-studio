<template>
  <!-- A div in both cases: the jump button inside must not sit in a button (filling in: inputs) -->
  <div
    ref="tile"
    :role="isFilling ? undefined : 'button'"
    :tabindex="isFilling ? undefined : 0"
    class="recipe-tile"
    :class="[
      {
        'recipe-tile--need': isRequired,
        'recipe-tile--marked': isMarked,
        'recipe-tile--filling': isFilling,
        'recipe-tile--lifted': isLifted,
        'recipe-tile--has-place': hasPlace,
      },
      tone ? `recipe-tile--${tone}` : '',
    ]"
    :data-tile="ingredient.key"
    :aria-pressed="isFilling ? undefined : isMarked"
    @click="emit('pick', tile as HTMLElement)"
    @keydown.enter.self.prevent="!isFilling && emit('pick', tile as HTMLElement)"
    @keydown.space.self.prevent="!isFilling && emit('pick', tile as HTMLElement)"
    @focusin="isFilling && !isMarked && emit('pick', tile as HTMLElement)"
  >
    <span class="recipe-tile__body">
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
        v-if="shownNote"
        class="recipe-tile__desc"
        :class="{ 'recipe-tile__desc--warn': shownNote.isWarning }"
        :title="shownNote.text"
      >
        <span v-if="shownNote.icon" class="mdi recipe-tile__desc-icon" :class="shownNote.icon" />
        {{ shownNote.text }}
      </span>
      <span v-else-if="ingredient.description" class="recipe-tile__desc">{{
        ingredient.description
      }}</span>
    </span>
    <!-- Fund 25: a click on the tile only marks; this goes to the first place in the flow -->
    <TileJump v-if="hasPlace" @jump="places?.jump(ingredient.key)" />
    <!-- Fund 36, 37: a row let go on the tile of a place goes in here, the page stays where it is -->
    <SlotTileChoices
      v-if="isFilling && ingredient.field === FIELD_KIND.slot"
      :slot-key="ingredient.key"
      :tile="tile"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, inject, ref } from "vue";
import { useI18n } from "vue-i18n";

import { useDragSession } from "@/composables/dragDrop/useDragSession";
import { useFlowTexts } from "@/composables/texts/useFlowTexts";
import { FIELD_KIND } from "@/core/blueprints/import/blueprintFormat";
import { INGREDIENT_ROLE, type Ingredient } from "@/core/blueprints/recipe/recipe";
import { useLookupsStore } from "@/stores/lookupsStore";
import { isEndlessLoopPlace } from "@/utils/blueprints/endlessLoop";
import { selectorWordKey, valueText } from "@/utils/blueprints/ingredientText";
import * as placeId from "@/utils/blueprints/placeId";

import { SLOT_STEPS, TILE_PLACES } from "./recipeMarks";
import SlotTileChoices from "./SlotTileChoices.vue";
import TileJump from "./TileJump.vue";

/** How a tile is framed while filling in: a value missing, or one that does not fit. */
export type TileTone = "missing" | "wrong";

/** A line under the value while filling in, in place of the author's words. */
export type TileNote = {
  text: string;
  isWarning: boolean;
  /**
   * The warning sign before the line: every warning line has it (a value that does not fit, a
   * "Wiederholen, solange" without a condition). The frame comes from the tone `wrong` alone.
   */
  icon?: string;
};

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

/** The page's jump to a place (RecipeView); an ingredient without a place gets no button. */
const places = inject(TILE_PLACES, null);
const hasPlace = computed(() => places?.has(props.ingredient.key) ?? false);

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

/** A place that leaves "Wiederholen, solange" without a condition says what HA does then (Fund 85 d). */
const shownNote = computed<TileNote | null>(() => {
  if (props.note) return props.note;
  const recipe = places?.recipe?.();
  const value = slots?.valueOf(props.ingredient.key);
  if (!recipe || !isEndlessLoopPlace({ recipe, ingredient: props.ingredient, value })) return null;
  // The flow editor's sentence, one source (Session 144 Punkt 8): HA ends the whole run
  const lead = t("blueprints.fill.endlessLoopLead");
  return {
    text: t("flow.branch.alwaysWhile", { lead }),
    isWarning: true,
    icon: "mdi-alert-outline",
  };
});
</script>

<style scoped>
.recipe-tile {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  min-width: 0;
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  background: var(--surface);
  color: var(--fg);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.recipe-tile__body {
  display: grid;
  align-content: start;
  gap: 3px;
  min-width: 0;
  padding: 8px 10px;
}

.recipe-tile--has-place .recipe-tile__label {
  padding-right: 26px;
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

/* The mark wins over the warning frame; the sign and the line stay warning-coloured */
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
  font-size: var(--font-size-12);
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
  font-size: var(--font-size-14);
  font-weight: 600;
}

.recipe-tile--filling {
  cursor: default;
}

.recipe-tile__desc {
  display: -webkit-box;
  overflow: hidden;
  color: var(--muted);
  font-size: var(--font-size-12);
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.recipe-tile__desc--warn {
  color: var(--warn);
}

.recipe-tile__desc-icon {
  margin-right: 3px;
  vertical-align: -1px;
}
/* Narrow: the tile is split, about four fifths tile and a fifth of its own, at least 44 px, a line
   between (a frame, no coloured strip) */
@media (max-width: 820px) {
  .recipe-tile--has-place {
    grid-template-columns: minmax(0, 1fr) max(44px, 20%);
  }

  .recipe-tile--has-place .recipe-tile__label {
    padding-right: 0;
  }
}
</style>
