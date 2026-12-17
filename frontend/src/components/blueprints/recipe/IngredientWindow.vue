<template>
  <Teleport to="body">
    <div
      ref="panel"
      class="ingredient-window"
      data-own-scroll
      :style="positionStyle"
      role="dialog"
      :aria-label="title"
      data-ingredient-window
      @keydown.esc.stop="emit('close')"
    >
      <div class="ingredient-window__head">
        <span class="ingredient-window__title">{{ title }}</span>
        <PopoverClose @close="emit('close')" />
      </div>

      <!-- An own blueprint (0.17 scenes B, E): where the value comes from, one control for every place -->
      <template v-if="isAuthoring">
        <SegmentedControl
          :model-value="mode"
          :options="modeOptions"
          :label="t('blueprints.own.modeLabel')"
          is-fill
          data-window-mode
          @update:model-value="(value) => emit('mode', value)"
        />
        <template v-if="fixed">
          <div class="ingredient-window__value">
            <span class="field-label">{{ t("blueprints.own.value") }}</span>
            <b :class="{ 'is-missing': isFixedMissing }">{{
              isFixedMissing ? t("blueprints.own.valueMissing") : fixed.text
            }}</b>
            <button type="button" class="btn" data-window-edit-value @click="emit('editValue')">
              <span class="mdi mdi-pencil-outline" />{{ t("blueprints.own.changeValue") }}
            </button>
          </div>
          <p class="ingredient-window__why">{{ t("blueprints.own.fixedWords") }}</p>
        </template>
        <template v-else-if="ingredient">
          <div v-if="!isRequired && !isSlot" class="ingredient-window__value">
            <span class="field-label">{{ t("blueprints.window.default") }}</span>
            <FillValue
              :ingredient="ingredient"
              :value="ingredient.default"
              :names="names"
              @update="(value) => emit('default', value)"
            />
          </div>
          <p v-else class="ingredient-window__why">
            {{ isSlot ? t("blueprints.own.slotWords") : t("blueprints.own.requiredWords") }}
          </p>
          <!-- HA 2026.11 `visible`: kept as written, no editor for it -->
          <p v-if="shownWhen" class="ingredient-window__why" data-window-visible>
            <span class="mdi mdi-eye-outline" /> {{ shownWhen }}
          </p>
          <label class="ingredient-window__field">
            <span class="field-label">{{ t("blueprints.own.name") }}</span>
            <input
              ref="nameInput"
              class="field-input"
              :value="ingredient.name"
              maxlength="200"
              data-window-name
              @change="(event) => emit('words', { name: inputText(event) || ingredient!.name })"
            />
          </label>
          <label class="ingredient-window__field">
            <span class="field-label">{{ t("blueprints.own.description") }}</span>
            <input
              class="field-input"
              :value="ingredient.description"
              :placeholder="t('blueprints.own.optionalWord')"
              maxlength="500"
              data-window-description
              @change="(event) => emit('words', { description: inputText(event) })"
            />
          </label>
        </template>
        <!-- One line kept for a hint, so the window never jumps -->
        <small class="ingredient-window__hint" :class="{ 'is-warn': hint?.isWarning }">{{
          hint?.text ?? ""
        }}</small>
      </template>

      <template v-else-if="ingredient">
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
        <p v-if="shownWhen" class="ingredient-window__desc" data-window-visible>
          <span class="mdi mdi-eye-outline" /> {{ shownWhen }}
        </p>
        <p class="ingredient-window__desc">
          {{ ingredient.description || t("blueprints.window.noDescription") }}
        </p>
      </template>
      <template v-else-if="fixed">
        <p class="ingredient-window__desc">
          <b>{{ fixed.text }}</b>
          <br />
          {{ t("blueprints.own.fixedForeign") }}
        </p>
      </template>

      <p v-if="isTechnicalDetailsVisible" class="ingredient-window__key mono">
        {{ ingredient?.key ?? fixed?.path }}
      </p>
      <div v-if="ingredient" class="ingredient-window__places">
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
import { computed, nextTick, onMounted, ref, toRef } from "vue";
import { useI18n } from "vue-i18n";

import PopoverClose from "@/components/common/PopoverClose.vue";
import SegmentedControl from "@/components/common/SegmentedControl.vue";
import { useAnchoredPlacement } from "@/composables/panels/useAnchoredPlacement";
import { usePageScrollLock } from "@/composables/panels/usePageScrollLock";
import { useTagHint } from "@/composables/blueprints/useTagHint";
import { useFlowTexts } from "@/composables/texts/useFlowTexts";
import { FIELD_KIND } from "@/core/blueprints/import/blueprintFormat";
import { PLACE_MODE, type FixLock, type PlaceMode } from "@/core/blueprints/recipe/ownEdit";
import { INGREDIENT_ROLE, type Ingredient, type Recipe } from "@/core/blueprints/recipe/recipe";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { SegmentedOption } from "@/types/segmented";
import { selectorWordKey, valueText } from "@/utils/blueprints/ingredientText";
import type { FixedPlace } from "@/utils/blueprints/ownPlaces";
import { shownWhenText } from "@/utils/blueprints/visibleText";

import FillValue from "../fill/FillValue.vue";

/**
 * The window of a tile (0.17, dummy version 70/71). Read-only for a blueprint one only looks at:
 * required or optional, what it takes, its default, the author's words, and its places in the flow
 * with arrows from one to the next. On an own blueprint (scenes B, E) it changes the place: Fest |
 * Optional | Pflicht (what cannot be is locked with its reason), the default or the fixed value,
 * name and explanation, and one line kept for a hint.
 */
const LOCK_TEXT: Record<FixLock, string> = {
  thing: "blueprints.own.lockThing",
  slot: "blueprints.own.lockSlot",
  formula: "blueprints.own.lockFormula",
};

const props = defineProps<{
  recipe: Recipe;
  /** The ingredient, or null for a fixed value (`fixed`). */
  ingredient: Ingredient | null;
  fixed?: FixedPlace | null;
  anchor: HTMLElement;
  /** Places in the flow, and which one is current (0-based; -1 for none yet). */
  placeCount: number;
  placeIndex: number;
  isTechnicalDetailsVisible: boolean;
  isAuthoring?: boolean;
  /** Why "Fest" is locked for this ingredient; null when it is open. */
  fixLock?: FixLock | null;
  /** A fixed value that cannot go back to an ingredient: its places differ by now. */
  isOpenLocked?: boolean;
  isFixedMissing?: boolean;
  /** Names of things, for a default that names one. */
  names?: Record<string, string>;
  /** Puts the cursor into the name (a fixed value just became an ingredient). */
  isNameFocused?: boolean;
}>();

const emit = defineEmits<{
  close: [];
  /** The previous (-1) or next (1) place in the flow. */
  step: [direction: number];
  mode: [mode: PlaceMode];
  words: [words: { name?: string; description?: string }];
  default: [value: unknown];
  /** "Wert ändern": the flow's value editor opens at the place. */
  editValue: [];
}>();

const { t } = useI18n();
const lookups = useLookupsStore();
const flowTexts = useFlowTexts();
const tagHint = useTagHint();
const panel = ref<HTMLElement | null>(null);
const nameInput = ref<HTMLInputElement | null>(null);
const isNarrow = useMediaQuery("(max-width: 560px)");

const isRequired = computed(() => props.ingredient?.role === INGREDIENT_ROLE.required);
const isSlot = computed(() => props.ingredient?.field === FIELD_KIND.slot);
const title = computed(
  () => props.ingredient?.name ?? props.fixed?.title ?? t("blueprints.own.fixed"),
);
const names = computed(() => props.names ?? lookups.entityNames);

const mode = computed<PlaceMode>(() => {
  if (props.fixed) return PLACE_MODE.fixed;
  return isRequired.value ? PLACE_MODE.required : PLACE_MODE.optional;
});

/** Why "Fest" cannot be, in a tooltip and in the hint line. */
const lockText = computed(() => (props.fixLock ? t(LOCK_TEXT[props.fixLock]) : null));
/** A fixed value whose places hold different values by now cannot open (review 16.12., 15). */
const openLock = computed(() => (props.isOpenLocked ? t("blueprints.own.lockDifferent") : null));

const modeOptions = computed<SegmentedOption<PlaceMode>[]>(() => [
  {
    value: PLACE_MODE.fixed,
    label: t("blueprints.own.modeFixed"),
    isDisabled: Boolean(lockText.value),
    title: lockText.value ?? undefined,
  },
  {
    value: PLACE_MODE.optional,
    label: t("blueprints.own.modeOptional"),
    isDisabled: isSlot.value || Boolean(openLock.value),
    title: openLock.value ?? undefined,
  },
  {
    value: PLACE_MODE.required,
    label: t("blueprints.own.modeRequired"),
    isDisabled: isSlot.value || Boolean(openLock.value),
    title: openLock.value ?? undefined,
  },
]);

const hint = computed<{ text: string; isWarning: boolean } | null>(() => {
  if (props.fixed) {
    if (openLock.value) return { text: openLock.value, isWarning: false };
    return props.isFixedMissing ? { text: t("blueprints.own.hintMissing"), isWarning: true } : null;
  }
  const tags = tagHint(props.ingredient?.name) ?? tagHint(props.ingredient?.description);
  if (tags) return { text: tags, isWarning: true };
  if (lockText.value && !isSlot.value) return { text: lockText.value, isWarning: false };
  if (!isRequired.value && !isSlot.value)
    return { text: t("blueprints.own.hintOptional"), isWarning: false };
  return null;
});

const defaultText = computed(() =>
  props.ingredient
    ? valueText({
        ingredient: props.ingredient,
        value: props.ingredient.default,
        entityNames: lookups.entityNames,
        texts: flowTexts.value,
      })
    : "",
);
/** "Nur sichtbar, wenn …" (HA 2026.11 `visible`, the section's included); null when always shown. */
const shownWhen = computed(() =>
  props.ingredient ? shownWhenText({ recipe: props.recipe, key: props.ingredient.key, t }) : null,
);
const sectionName = computed(() => {
  const key = props.ingredient?.section;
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

function inputText(event: Event): string {
  return (event.target as HTMLInputElement).value.trim();
}

onMounted(() => {
  if (props.isNameFocused) {
    void nextTick(() => {
      nameInput.value?.focus();
      nameInput.value?.select();
    });
  }
});

// A click on the tile itself opens it again (the page does that), so it is not "outside"
onClickOutside(panel, () => emit("close"), {
  ignore: [toRef(props, "anchor"), ".quick-menu", ".chip-editor"],
});
// Scrolling inside stays inside: the page behind stands still (0.17-Fund 6, usePageScrollLock)
usePageScrollLock();
const { positionStyle } = useAnchoredPlacement({
  panel,
  anchor: toRef(props, "anchor"),
  isSheet: isNarrow,
});
</script>

<style scoped>
/* Lifts off the card: a lighter ground in the dark and the accent frame of its tile (version 71) */
.ingredient-window {
  position: fixed;
  z-index: 100;
  display: grid;
  gap: 8px;
  width: 340px;
  max-width: calc(100vw - 24px);
  max-height: min(520px, 80vh);
  overflow: auto;
  padding: 12px;
  border: 1px solid var(--accent);
  border-radius: 12px;
  background: var(--surface-raised);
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

.ingredient-window__desc,
.ingredient-window__why {
  margin: 0;
  font-size: 13px;
  white-space: pre-line;
}

.ingredient-window__why {
  color: var(--muted);
}

.ingredient-window__value {
  display: grid;
  gap: 4px;
  justify-items: start;
}

.ingredient-window__value b.is-missing {
  color: var(--warn);
}

.ingredient-window__field {
  display: grid;
  gap: 4px;
}

.ingredient-window__hint {
  min-height: 1.4em;
  color: var(--muted);
  font-size: 12px;
}

.ingredient-window__hint.is-warn {
  color: var(--warn);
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
