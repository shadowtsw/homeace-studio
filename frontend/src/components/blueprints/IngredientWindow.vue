<template>
  <Teleport to="body">
    <div
      ref="panel"
      class="ingredient-window"
      :style="positionStyle"
      role="dialog"
      :aria-label="ingredient.name"
      @keydown.esc.stop="emit('close')"
    >
      <div class="ingredient-window__head">
        <span class="ingredient-window__title">{{ ingredient.name }}</span>
        <PopoverClose @close="emit('close')" />
      </div>
      <div class="ingredient-window__role">
        <span class="ingredient-window__badge" :class="{ 'is-need': isRequired }">
          {{ isRequired ? t("blueprints.window.required") : t("blueprints.window.optional") }}
        </span>
        <span>{{ t(selectorWordKey(ingredient)) }}</span>
      </div>
      <dl class="ingredient-window__facts">
        <template v-if="!isRequired">
          <dt>{{ t("blueprints.window.default") }}</dt>
          <dd>{{ defaultText || t("blueprints.card.nothing") }}</dd>
        </template>
        <template v-if="sectionName">
          <dt>{{ t("blueprints.window.section") }}</dt>
          <dd>{{ sectionName }}</dd>
        </template>
      </dl>
      <p class="ingredient-window__desc">
        {{ ingredient.description || t("blueprints.window.noDescription") }}
      </p>
      <p v-if="isTechnicalDetailsVisible" class="ingredient-window__key mono">
        {{ ingredient.key }}
      </p>
      <div class="ingredient-window__places">
        <span>{{ placesLine }}</span>
        <template v-if="placeCount > 0">
          <button
            type="button"
            class="icon-btn"
            :aria-label="t('blueprints.window.previous')"
            :title="t('blueprints.window.previous')"
            @click="emit('step', -1)"
          >
            <span class="mdi mdi-chevron-up" />
          </button>
          <button
            type="button"
            class="icon-btn"
            :aria-label="t('blueprints.window.next')"
            :title="t('blueprints.window.next')"
            @click="emit('step', 1)"
          >
            <span class="mdi mdi-chevron-down" />
          </button>
        </template>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { onClickOutside, useMediaQuery } from "@vueuse/core";
import { computed, ref, toRef } from "vue";
import { useI18n } from "vue-i18n";

import PopoverClose from "@/components/common/PopoverClose.vue";
import { useAnchoredPlacement } from "@/composables/panels/useAnchoredPlacement";
import { useFlowTexts } from "@/composables/texts/useFlowTexts";
import { INGREDIENT_ROLE, type Ingredient, type Recipe } from "@/core/blueprints/recipe";
import { useLookupsStore } from "@/stores/lookupsStore";
import { selectorWordKey, valueText } from "@/utils/blueprints/ingredientText";

/**
 * The window of a tile (0.17, dummy version 70/71), read-only for a blueprint one only looks at:
 * required or optional, what it takes, its default, the author's words, and its places in the flow
 * with arrows from one to the next.
 */
const props = defineProps<{
  recipe: Recipe;
  ingredient: Ingredient;
  anchor: HTMLElement;
  /** Places in the flow, and which one is current (0-based; -1 for none yet). */
  placeCount: number;
  placeIndex: number;
  isTechnicalDetailsVisible: boolean;
}>();

const emit = defineEmits<{
  close: [];
  /** The previous (-1) or next (1) place in the flow. */
  step: [direction: number];
}>();

const { t } = useI18n();
const lookups = useLookupsStore();
const flowTexts = useFlowTexts();
const panel = ref<HTMLElement | null>(null);
const isNarrow = useMediaQuery("(max-width: 560px)");

const isRequired = computed(() => props.ingredient.role === INGREDIENT_ROLE.required);
const defaultText = computed(() =>
  valueText({
    ingredient: props.ingredient,
    value: props.ingredient.default,
    entityNames: lookups.entityNames,
    texts: flowTexts.value,
  }),
);
const sectionName = computed(() => {
  const key = props.ingredient.section;
  return key ? props.recipe.sections.find((item) => item.key === key)?.name || key : "";
});

const placesLine = computed(() => {
  if (props.placeCount === 0) return t("blueprints.window.noPlace");
  if (props.placeIndex < 0) {
    return t("blueprints.window.places", { count: props.placeCount }, props.placeCount);
  }
  return t(
    "blueprints.window.placeOf",
    { index: props.placeIndex + 1, count: props.placeCount },
    props.placeCount,
  );
});

// A click on the tile itself opens it again (the page does that), so it is not "outside"
onClickOutside(panel, () => emit("close"), { ignore: [toRef(props, "anchor")] });
const { positionStyle } = useAnchoredPlacement({
  panel,
  anchor: toRef(props, "anchor"),
  isSheet: isNarrow,
});
</script>

<style scoped>
.ingredient-window {
  position: fixed;
  z-index: 100;
  display: grid;
  gap: 8px;
  width: 340px;
  max-width: calc(100vw - 24px);
  max-height: min(460px, 75vh);
  overflow: auto;
  padding: 12px;
  border: 1px solid var(--accent);
  border-radius: 12px;
  background: var(--surface);
  box-shadow: var(--shadow);
}

@media (max-width: 560px) {
  .ingredient-window {
    inset: auto 0 0;
    width: 100%;
    max-width: none;
    border-radius: 14px 14px 0 0;
  }
}

.ingredient-window__head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.ingredient-window__title {
  font-size: 15px;
  font-weight: 700;
}

.ingredient-window__role {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--muted);
  font-size: 12.5px;
}

.ingredient-window__badge {
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--sunken);
  color: var(--muted);
  font-size: 11.5px;
  font-weight: 700;
}

.ingredient-window__badge.is-need {
  background: var(--warn-soft);
  color: var(--warn);
}

.ingredient-window__facts {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 2px 10px;
  margin: 0;
  font-size: 13px;
}

.ingredient-window__facts dt {
  color: var(--muted);
}

.ingredient-window__facts dd {
  margin: 0;
  font-weight: 600;
  overflow-wrap: anywhere;
}

.ingredient-window__desc {
  margin: 0;
  font-size: 13px;
  white-space: pre-line;
}

.ingredient-window__key {
  margin: 0;
  color: var(--muted);
  font-size: 12px;
}

.ingredient-window__places {
  display: flex;
  align-items: center;
  gap: 4px;
  padding-top: 6px;
  border-top: 1px solid var(--line);
  color: var(--muted);
  font-size: 12.5px;
}

.ingredient-window__places > span {
  flex: 1;
}
</style>
