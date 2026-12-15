<template>
  <div
    ref="root"
    class="recipe-view"
    :class="{ 'recipe-view--filling': isFilling, 'recipe-view--authoring': isAuthoring }"
  >
    <aside class="recipe-view__card" :aria-label="t('blueprints.card.label')">
      <RecipeCard
        :recipe="recipe"
        :form="form"
        :marked="marked"
        :tone-of="toneOf"
        :note-of="noteOf"
        :is-filling="isFilling"
        :is-mine="isMine"
        :fixed="isFilling ? undefined : fixedPlaces"
        :marked-fixed="markedFixed"
        :is-fixed-missing="isFixedMissing"
        :is-authoring="isAuthoring"
        :zone-of="isAuthoring ? zoneOf : undefined"
        :zone-class="isAuthoring ? zoneClass : undefined"
        :tile-attrs="isAuthoring ? tileAttrs : undefined"
        :tile-zone-of="isFilling ? tileDrop?.zoneOf : undefined"
        :tile-drop-class="isFilling ? tileDrop?.classOf : undefined"
        @pick="openTile"
        @pick-fixed="openFixedTile"
      >
        <template v-if="$slots.value" #value="{ ingredient }">
          <slot name="value" :ingredient="ingredient" />
        </template>
      </RecipeCard>
    </aside>
    <div class="recipe-view__flow">
      <!-- Filling in: the flow below the tiles, folded when it is large (dummy version 74) -->
      <button
        v-if="isFilling"
        type="button"
        class="recipe-view__fold"
        :aria-expanded="isFlowOpen"
        data-recipe-flow
        @click="isFlowOpen = !isFlowOpen"
      >
        <span class="mdi" :class="isFlowOpen ? 'mdi-chevron-down' : 'mdi-chevron-right'" />
        <span>{{ t("blueprints.fill.flow") }}</span>
        <small>{{ t("blueprints.fill.steps", { count: stepCount }, stepCount) }}</small>
      </button>
      <FlowView
        v-if="!isFilling || isFlowOpen"
        ref="flowView"
        :entity-id="flowId"
        :flow="displayFlow"
        :kind="recipe.domain"
        :is-loading="false"
        :has-error="false"
        :is-editable="isAuthoring"
        :is-technical-details-visible="isTechnicalDetailsVisible"
        :catalog="catalog"
        :area-id="null"
        :remove-note="isAuthoring ? removeNote : undefined"
        :block-extras="blockExtras"
        :own-mode="ownMode"
        is-recipe
        @change="onFlowChange"
      />
    </div>

    <!-- Where a dragged tile would stand among its neighbours (Fund 22): the line of the flow -->
    <Teleport to="body">
      <div
        v-if="tileLine"
        class="flow-insert-line"
        aria-hidden="true"
        data-insert-line="tile"
        :style="{
          left: `${tileLine.left}px`,
          top: `${tileLine.top}px`,
          width: `${tileLine.width}px`,
          height: `${tileLine.height}px`,
        }"
      />
    </Teleport>

    <IngredientWindow
      v-if="tileWindow && (windowIngredient || windowFixed)"
      :key="tileWindow.id"
      :recipe="recipe"
      :ingredient="windowIngredient"
      :fixed="windowFixed"
      :anchor="tileWindow.anchor"
      :place-count="markedPlaces.length"
      :place-index="placeIndex"
      :is-technical-details-visible="isTechnicalDetailsVisible"
      :is-authoring="isAuthoring"
      :fix-lock="windowIngredient ? fixLockOf(windowIngredient) : null"
      :is-fixed-missing="windowFixed ? isFixedMissing(windowFixed.path) : false"
      :is-name-focused="tileWindow.isNameFocused"
      @step="step"
      @close="tileWindow = null"
      @mode="(mode) => applyMode(tileWindow?.id ?? '', mode)"
      @words="(words) => draft && marked && own.editWords(draft, { key: marked, ...words })"
      @default="(value) => draft && marked && own.setDefault(draft, marked, value)"
      @edit-value="editFixedValue"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, provide, ref, toRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import FlowView from "@/components/flow/FlowView.vue";
import type { FillTileDrop } from "@/composables/blueprints/useFillTileDrop";
import { useRecipeFlow } from "@/composables/blueprints/useRecipeFlow";
import { useOwnSlots } from "@/composables/blueprints/useOwnSlots";
import { useRecipeFlowEdit } from "@/composables/blueprints/useRecipeFlowEdit";
import { useRecipePlaces, type TileWindow } from "@/composables/blueprints/useRecipePlaces";
import { useStepWords } from "@/composables/blueprints/useStepWords";
import { FIELD_KIND } from "@/core/blueprints/blueprintFormat";
import { buildForm, type HomeFacts } from "@/core/blueprints/formModel";
import { defaultSteps, fixLockOf } from "@/core/blueprints/ownEdit";
import { formInputsOf } from "@/core/blueprints/prefill";
import type { Ingredient, Recipe } from "@/core/blueprints/recipe";
import type { Raw } from "@/core/blueprints/tree";
import { useOwnBlueprintStore, type OwnDraft } from "@/stores/ownBlueprintStore";
import { fixedPlacesIn, type FixedPlace } from "@/utils/blueprints/ownPlaces";
import { countBlocks } from "@/utils/blueprints/recipeFlow";
import type { ShareTarget } from "@/utils/blueprints/shareBits";
import { plainCopy } from "@/utils/plainCopy";

import IngredientWindow from "./IngredientWindow.vue";
import RecipeCard from "./RecipeCard.vue";
import type { TileNote, TileTone } from "./RecipeTile.vue";
import SlotLane from "./SlotLane.vue";
import { RECIPE_MARKS, SLOT_STEPS } from "./recipeMarks";

/**
 * A recipe as one page (0.17 scene A2, owner 07.12.): the recipe card on the left, the flow on the
 * right. A tile marks its ingredient, opens its window and the flow jumps to its first place; a
 * place in the flow marks its ingredient and the card scrolls to its tile, without a window.
 *
 * With a `draft` it edits an own blueprint (scenes B, E, E2): the card's groups are drop places
 * (required, optional, fixed), places carry the context menu (Fest · Optional · Pflicht ·
 * "Bearbeiten …"), the window changes them, and the flow is the app's flow editor.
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
  noteOf?: (key: string) => TileNote | null;
  /** Checks values against the home while filling in; an empty home while only looking. */
  home?: HomeFacts;
  /**
   * Filling in (scene A3): tiles on top over the full width, the flow below; a click only marks,
   * the list column shows what can go in. No window.
   */
  isFilling?: boolean;
  /** A finished entry: whether a value is its own ("Nur meine" of a large blueprint). */
  isMine?: (key: string) => boolean;
  /** An own blueprint being edited; its `recipe` is the one shown. */
  draft?: OwnDraft | null;
  /** Filling in: rows of the list column dropped onto a tile (0.17-Fund 2, `useFillTileDrop`). */
  tileDrop?: FillTileDrop;
  /** A finished entry's own `mode` beside the blueprint: the mode row shows it, read-only. */
  ownMode?: string | null;
}>();

/** The marked ingredient; the page may hold it (the list column follows it while filling in). */
const marked = defineModel<string | null>("marked", { default: null });

const emit = defineEmits<{
  /** Own steps of a place changed while filling in (0.17 point 6); undefined leaves it out. */
  "set-value": [key: string, value: Record<string, unknown>[] | undefined];
}>();

defineSlots<{
  value?: (props: { ingredient: Ingredient }) => unknown;
}>();

const { t } = useI18n();
const own = useOwnBlueprintStore();
const root = ref<HTMLElement | null>(null);
const flowView = ref<InstanceType<typeof FlowView> | null>(null);
/** The current place of the marked ingredient; -1 before one was picked. */
const placeIndex = ref(-1);
/** The marked fixed value (its path); never together with a marked ingredient. */
const markedFixed = ref<string | null>(null);
/** The window at a tile: `in:<key>` or `fx:<path>`. */
const tileWindow = ref<TileWindow | null>(null);

const isAuthoring = computed(() => Boolean(props.draft));
const { displayFlow, catalog, places } = useRecipeFlow(toRef(props, "recipe"), {
  placeText: (key) => props.valueText?.(key) ?? null,
  ingredientValue: (key) => props.values?.[key],
});

const form = computed(() =>
  buildForm({
    inputs: formInputsOf(props.recipe.ingredients),
    sections: props.recipe.sections,
    values: props.values ?? {},
    home: props.home ?? { entities: [], devices: [], areaIds: [] },
    // Inputs HA hides by `visible` hide only while values are filled in (A3, A4)
    isVisibleApplied: props.values !== undefined,
  }),
);

/** A flow of up to this many steps starts open while filling in. */
const OPEN_FLOW_UP_TO = 40;
const stepCount = computed(() => (displayFlow.value ? countBlocks(displayFlow.value) : 0));
const isFlowOpen = ref(stepCount.value <= OPEN_FLOW_UP_TO);

defineExpose({ form, goTo });

const byKey = computed(() => new Map(props.recipe.ingredients.map((item) => [item.key, item])));
const fixedPlaces = computed<FixedPlace[]>(() =>
  displayFlow.value ? fixedPlacesIn(displayFlow.value) : [],
);
const fixedByPath = computed(() => new Map(fixedPlaces.value.map((item) => [item.path, item])));
const windowIngredient = computed(() => {
  const id = tileWindow.value?.id ?? "";
  return id.startsWith("in:") ? (byKey.value.get(id.slice(3)) ?? null) : null;
});
const windowFixed = computed(() => {
  const id = tileWindow.value?.id ?? "";
  return id.startsWith("fx:") ? (fixedByPath.value.get(id.slice(3)) ?? null) : null;
});
const markedPlaces = computed(() => places.value.filter((place) => place.key === marked.value));
/** A step shown from the share page (an action name, a formula): framed until something is marked. */
const shownStep = ref<string | null>(null);
const currentBlock = computed(() => {
  if (markedFixed.value) return fixedByPath.value.get(markedFixed.value)?.blockId ?? null;
  return markedPlaces.value[placeIndex.value]?.blockId ?? shownStep.value;
});
watch([marked, markedFixed], ([key, path]) => {
  if (key || path) shownStep.value = null;
});

/**
 * "Zur Zutat machen" from the share page (0.17): the ingredient or fixed value gets its window with
 * "Fest / Optional / Pflicht"; an action name or a formula only shows its step, changed in the flow.
 */
function goTo(target: ShareTarget): void {
  if (target.kind === "ingredient" && byKey.value.has(target.key)) {
    marked.value = target.key;
    markedFixed.value = null;
    placeIndex.value = markedPlaces.value.length > 0 ? 0 : -1;
    openWindowAt(`in:${target.key}`);
    showPlace();
  } else if (target.kind === "fixed" && fixedByPath.value.has(target.path)) {
    marked.value = null;
    markedFixed.value = target.path;
    openWindowAt(`fx:${target.path}`);
    showPlace();
  } else if (target.kind === "step") {
    marked.value = null;
    markedFixed.value = null;
    tileWindow.value = null;
    shownStep.value = target.blockId;
    isFlowOpen.value = true;
    showPlace();
  }
}

function isFixedMissing(path: string): boolean {
  return props.draft?.missing.includes(path) ?? false;
}

function scrollTo(selector: string): void {
  void nextTick(() => {
    root.value?.querySelector(selector)?.scrollIntoView({ block: "center", behavior: "smooth" });
  });
}

function showPlace(): void {
  if (currentBlock.value) scrollTo(`[data-block-id="${CSS.escape(currentBlock.value)}"]`);
}

/** A tile: mark it, open its window (not while filling in), the flow jumps to its first place. */
function openTile({ key, anchor }: { key: string; anchor: HTMLElement }): void {
  if (props.isFilling && marked.value === key) return;
  marked.value = key;
  markedFixed.value = null;
  placeIndex.value = markedPlaces.value.length > 0 ? 0 : -1;
  tileWindow.value = props.isFilling ? null : { id: `in:${key}`, anchor };
  showPlace();
}

/** A fixed value's tile: mark it, its window, the flow shows its step. */
function openFixedTile({ path, anchor }: { path: string; anchor: HTMLElement }): void {
  marked.value = null;
  markedFixed.value = path;
  tileWindow.value = { id: `fx:${path}`, anchor };
  showPlace();
}

/** A place in the flow: mark its ingredient, the card scrolls to its tile; no window. */
function pickPlace({ key, blockId }: { key: string; blockId: string }): void {
  marked.value = key;
  markedFixed.value = null;
  placeIndex.value = markedPlaces.value.findIndex((place) => place.blockId === blockId);
  tileWindow.value = null;
  scrollTo(`[data-tile="${CSS.escape(key)}"]`);
}

/** A fixed value in the flow: its tile is marked (the flow editor opens its value). */
function pickFixed({ path }: { path: string; blockId: string }): void {
  marked.value = null;
  markedFixed.value = path;
  tileWindow.value = null;
  scrollTo(`[data-fixed-tile="${CSS.escape(path)}"]`);
}

/** ▲ ▼ in the window: from place to place, round. */
function step(direction: number): void {
  const count = markedPlaces.value.length;
  if (count === 0) return;
  placeIndex.value = (placeIndex.value + direction + count) % count;
  showPlace();
}

// Another blueprint: nothing stays marked
watch(
  () => props.flowId,
  () => {
    markedFixed.value = null;
    tileWindow.value = null;
    shownStep.value = null;
  },
);

/** Opens the window at the tile of a place, once the card shows it. */
function openWindowAt(id: string, { isNameFocused = false } = {}): void {
  void nextTick(() => {
    const selector = id.startsWith("in:")
      ? `[data-tile="${CSS.escape(id.slice(3))}"]`
      : `[data-fixed-tile="${CSS.escape(id.slice(3))}"]`;
    const anchor = root.value?.querySelector<HTMLElement>(selector);
    if (!anchor) return;
    anchor.scrollIntoView({ block: "nearest" });
    tileWindow.value = { id, anchor, isNameFocused };
  });
}

// An own blueprint: where a place gets its value (window, dragging, context menu)
const {
  applyMode,
  pressPlace,
  zoneOf,
  zoneClass,
  tileAttrs,
  line: tileLine,
} = useRecipePlaces({
  draft: () => props.draft,
  isAuthoring,
  byKey,
  fixedByPath,
  marked,
  markedFixed,
  tileWindow,
  openWindowAt,
  isFixedMissing,
});

// The flow editor on an own blueprint (scene E2)
const { onFlowChange, removeNote, askThing, editFixedValue } = useRecipeFlowEdit({
  draft: () => props.draft,
  recipe: () => props.recipe,
  root,
  flowView,
  byKey,
  marked,
  markedFixed,
  tileWindow,
  windowFixed,
  openWindowAt,
});

// Places for own steps of an own blueprint: made from steps, added, fixed again (0.17-Fund 15)
const slotDefaults = (): unknown[] =>
  props.recipe.ingredients
    .filter((item) => item.field === FIELD_KIND.slot)
    // Plain copies: the recipe is reactive, and the core copies with structuredClone
    .flatMap((item) => defaultSteps(plainCopy(item)));
const stepWords = useStepWords(slotDefaults);
const { extras: blockExtras } = useOwnSlots({
  draft: () => props.draft,
  recipe: () => props.recipe,
  root,
  flowView,
  displayFlow,
  marked,
  words: stepWords,
});

/** "Leer gelassen: „…““: what a place for own steps runs when nothing is set (0.17-Fund 15, C). */
function slotDefaultText(key: string): string | null {
  const ingredient = byKey.value.get(key);
  if (ingredient?.field !== FIELD_KIND.slot) return null;
  const steps = defaultSteps(plainCopy(ingredient));
  return steps.length > 0
    ? t("blueprints.own.slot.leftEmpty", { steps: stepWords.stepsText(steps) })
    : null;
}

provide(RECIPE_MARKS, {
  marked,
  currentBlock,
  pick: pickPlace,
  nameOf: (key) => byKey.value.get(key)?.name ?? key,
  valueText: (key) => props.valueText?.(key) ?? null,
  isOpen: (key) => props.isOpen?.(key) ?? false,
  get isAuthoring() {
    return isAuthoring.value;
  },
  pressPlace,
  isFixed: (path) => isAuthoring.value && fixedByPath.value.has(path),
  isFixedMissing,
  markedFixed,
  pickFixed,
  askThing: (options) => askThing(options),
  // Filling in or changing values: a place for own steps holds the app's flow editor on them
  get slotLane() {
    return props.isFilling && props.values ? SlotLane : undefined;
  },
});
provide(SLOT_STEPS, {
  valueOf: (key) => props.values?.[key],
  set: (key, steps) => emit("set-value", key, steps),
  ingredientOf: (key) => byKey.value.get(key) ?? null,
  defaultText: slotDefaultText,
});
</script>

<style scoped>
.recipe-view.recipe-view--filling {
  grid-template-columns: minmax(0, 1fr);
}

.recipe-view.recipe-view--filling .recipe-view__card {
  position: static;
  max-height: none;
  overflow: visible;
}

.recipe-view__fold {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 8px;
  padding: 2px 0;
  border: 0;
  background: none;
  color: var(--fg);
  font: inherit;
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;
}

.recipe-view__fold small {
  color: var(--muted);
  font-size: 12px;
  font-weight: 400;
}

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
