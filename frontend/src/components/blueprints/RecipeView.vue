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
        is-recipe
        @change="onFlowChange"
      />
    </div>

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
import { computed, nextTick, onBeforeUnmount, provide, ref, toRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import FlowView from "@/components/flow/FlowView.vue";
import type { FillTileDrop } from "@/composables/blueprints/useFillTileDrop";
import { useRecipeFlow } from "@/composables/blueprints/useRecipeFlow";
import {
  DRAG_KIND,
  DROP_READY,
  pressToDrag,
  refusalKeyOf,
  useDragSession,
  type DropZone,
} from "@/composables/dragDrop/useDragSession";
import { buildForm, type HomeFacts } from "@/core/blueprints/formModel";
import {
  fixLockOf,
  modeOf,
  onlyUsedIn,
  PLACE_MODE,
  placesOf,
  type PlaceMode,
} from "@/core/blueprints/ownEdit";
import { formInputsOf } from "@/core/blueprints/prefill";
import type { Ingredient, Recipe } from "@/core/blueprints/recipe";
import { THING_SELECTORS } from "@/core/blueprints/selectors";
import { valueAt, type Raw } from "@/core/blueprints/tree";
import { useContextMenuStore } from "@/stores/contextMenuStore";
import { useOwnBlueprintStore, type OwnDraft } from "@/stores/ownBlueprintStore";
import { useToastStore } from "@/stores/toastStore";
import type { ChipEdit, FlowChange } from "@/types/editor";
import { fixedPlacesIn, type FixedPlace } from "@/utils/blueprints/ownPlaces";
import { plainCopy } from "@/utils/plainCopy";
import { placeMenu } from "@/utils/blueprints/placeMenu";
import { countBlocks, markedFlow } from "@/utils/blueprints/recipeFlow";
import type { ShareTarget } from "@/utils/blueprints/shareBits";

import IngredientWindow from "./IngredientWindow.vue";
import RecipeCard, { type RecipeZone } from "./RecipeCard.vue";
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
const toasts = useToastStore();
const contextMenu = useContextMenuStore();
const dragSession = useDragSession();
const root = ref<HTMLElement | null>(null);
const flowView = ref<InstanceType<typeof FlowView> | null>(null);
/** The current place of the marked ingredient; -1 before one was picked. */
const placeIndex = ref(-1);
/** The marked fixed value (its path); never together with a marked ingredient. */
const markedFixed = ref<string | null>(null);
/** The window at a tile: `in:<key>` or `fx:<path>`. */
const tileWindow = ref<{ id: string; anchor: HTMLElement; isNameFocused?: boolean } | null>(null);

const isAuthoring = computed(() => Boolean(props.draft));
const { displayFlow, catalog, places } = useRecipeFlow(toRef(props, "recipe"));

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

// ---- An own blueprint: where a place gets its value ----

const ZONE_MODE: Record<RecipeZone, PlaceMode> = {
  required: PLACE_MODE.required,
  optional: PLACE_MODE.optional,
  fixed: PLACE_MODE.fixed,
};

/** The mode of a place now (`in:<key>` / `fx:<path>`); null when it is gone. */
function modeNow(id: string): PlaceMode | "slot" | null {
  if (id.startsWith("fx:")) return fixedByPath.value.has(id.slice(3)) ? PLACE_MODE.fixed : null;
  const ingredient = byKey.value.get(id.slice(3));
  if (!ingredient) return null;
  return ingredient.field === "slot" ? "slot" : modeOf(ingredient);
}

/** May the place go to this mode, and if not, why (in plain words). */
function canMode(id: string, mode: PlaceMode): { isOk: boolean; text: string } {
  const now = modeNow(id);
  if (now === null) return { isOk: false, text: "" };
  if (now === "slot") return { isOk: false, text: t("blueprints.own.lockSlot") };
  if (now === mode) return { isOk: false, text: t(`blueprints.own.already.${mode}`) };
  if (mode === PLACE_MODE.fixed) {
    const ingredient = byKey.value.get(id.slice(3));
    const lock = ingredient ? fixLockOf(ingredient) : null;
    if (lock) return { isOk: false, text: t(`blueprints.own.lock${capital(lock)}`) };
  }
  return { isOk: true, text: t(`blueprints.own.dropTo.${mode}`) };
}

function capital(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/** Changes a place; the place stays marked, a new ingredient gets its name typed right away. */
function applyMode(id: string, mode: PlaceMode): void {
  const draft = props.draft;
  if (!draft || !canMode(id, mode).isOk) return;
  if (id.startsWith("fx:")) {
    const fixed = fixedByPath.value.get(id.slice(3));
    if (!fixed) return;
    const key = own.setMode(draft, { fixed }, mode);
    if (!key) return;
    markedFixed.value = null;
    marked.value = key;
    openWindowAt(`in:${key}`, { isNameFocused: true });
    return;
  }
  const key = id.slice(3);
  const paths = placesOf(draft.recipe, key);
  own.setMode(draft, { key }, mode);
  if (mode === PLACE_MODE.fixed) {
    marked.value = null;
    markedFixed.value = paths[0] ?? null;
    // A fixed value without a value: its window, so it can be given right away
    if (paths[0] && isFixedMissing(paths[0])) openWindowAt(`fx:${paths[0]}`);
    else tileWindow.value = null;
  } else if (tileWindow.value) {
    openWindowAt(id);
  }
}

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

// ---- Dragging a place into a group of the card ----

const overZone = ref<RecipeZone | null>(null);
const placeDrag = computed(() =>
  dragSession.active.value?.kind === DRAG_KIND.place ? dragSession.active.value : null,
);

function placeName(id: string): string {
  if (id.startsWith("fx:")) return fixedByPath.value.get(id.slice(3))?.title ?? "";
  return byKey.value.get(id.slice(3))?.name ?? "";
}

function pressPlace(event: PointerEvent, id: string): void {
  if (!props.draft) return;
  pressToDrag(event, () => ({
    kind: DRAG_KIND.place,
    id,
    ids: [id],
    look: { icon: null, fallback: "mdi-drag", tone: "", name: placeName(id) },
  }));
}

const zones = Object.fromEntries(
  (Object.keys(ZONE_MODE) as RecipeZone[]).map((name): [RecipeZone, DropZone] => [
    name,
    {
      ready(drag) {
        if (refusalKeyOf(drag.kind)) return DROP_READY.no;
        if (drag.kind !== DRAG_KIND.place) return DROP_READY.none;
        return canMode(drag.id, ZONE_MODE[name]).isOk ? DROP_READY.ok : DROP_READY.no;
      },
      over(drag) {
        // A device of the fill list never goes into a group of an own blueprint, nor a blueprint
        const refusal = refusalKeyOf(drag.kind);
        if (refusal) return { text: t(refusal), isOk: false, isSingle: true };
        if (drag.kind !== DRAG_KIND.place) return null;
        overZone.value = name;
        const answer = canMode(drag.id, ZONE_MODE[name]);
        return { text: answer.text, isOk: answer.isOk, isSingle: true };
      },
      leave() {
        if (overZone.value === name) overZone.value = null;
      },
      drop(drag) {
        overZone.value = null;
        if (drag.kind !== DRAG_KIND.place) return;
        applyMode(drag.id, ZONE_MODE[name]);
      },
    },
  ]),
) as Record<RecipeZone, DropZone>;

function zoneOf(name: RecipeZone): DropZone {
  return zones[name];
}

function zoneClass(name: RecipeZone): string {
  const drag = placeDrag.value;
  if (!drag) return "";
  if (!canMode(drag.id, ZONE_MODE[name]).isOk) return "is-drop-no";
  return overZone.value === name ? "is-drop-ok is-drop-over" : "is-drop-ok";
}

/** A tile of an own blueprint: its context menu, and a press may drag it. */
function tileAttrs(id: string): Record<string, unknown> {
  return {
    "data-ctx": `place:${id}`,
    onPointerdown: (event: PointerEvent) => pressPlace(event, id),
  };
}

// ---- The context menu of a place (right click, long press) ----

function menuOf(id: string) {
  if (!props.draft || modeNow(id) === null) return null;
  const now = modeNow(id);
  const modes: PlaceMode[] = [PLACE_MODE.fixed, PLACE_MODE.optional, PLACE_MODE.required];
  const lines = modes.map((mode) => {
    const answer = canMode(id, mode);
    const isNow = now === mode;
    return {
      id: mode,
      label: t(`blueprints.own.mode${capital(mode)}`),
      icon: isNow ? "mdi-check" : undefined,
      isDisabled: !answer.isOk && !isNow,
      sub: !answer.isOk && !isNow ? answer.text : undefined,
    };
  });
  return {
    title: placeName(id),
    items: [
      ...lines,
      { id: "edit", label: t("blueprints.own.editPlace"), icon: "mdi-pencil-outline" },
    ],
    onPick: (picked: string) => {
      contextMenu.close();
      if (picked === "edit") {
        if (id.startsWith("in:")) {
          marked.value = id.slice(3);
          markedFixed.value = null;
        } else {
          marked.value = null;
          markedFixed.value = id.slice(3);
        }
        openWindowAt(id);
        return;
      }
      const line = lines.find((item) => item.id === picked);
      if (line && !line.isDisabled && !line.icon) applyMode(id, picked as PlaceMode);
    },
  };
}

watch(
  isAuthoring,
  (isOn) => {
    if (isOn) placeMenu.value = menuOf;
    else if (placeMenu.value === menuOf) placeMenu.value = null;
  },
  { immediate: true },
);
onBeforeUnmount(() => {
  if (placeMenu.value === menuOf) placeMenu.value = null;
});

// ---- The flow editor on an own blueprint (scene E2) ----

function onFlowChange(change: FlowChange): void {
  const draft = props.draft;
  if (!draft) return;
  const newBlock = change.type === "insert" ? newBlockId(draft.recipe, change.listPath) : null;
  const dropped = own.changeFlow(draft, change);
  if (marked.value && !byKey.value.has(marked.value)) marked.value = null;
  if (markedFixed.value && valueAt(draft.recipe.flow, markedFixed.value) === undefined) {
    markedFixed.value = null;
  }
  if (dropped.length > 0) {
    toasts.show({
      text: t("blueprints.own.droppedWithStep", {
        names: dropped.map((item) => t("blueprints.own.quoted", { name: item.name })).join(", "),
      }),
      tone: "info",
    });
  }
  // A new step that needs a thing asks right away which ingredient brings it (dummy version 72)
  if (newBlock) {
    void nextTick(() => {
      const block = root.value?.querySelector(`[data-block-id="${CSS.escape(newBlock)}"]`);
      block?.scrollIntoView({ block: "nearest" });
      block
        ?.querySelector<HTMLElement>(".flow-block-chip--entity.flow-block-chip--missing")
        ?.click();
    });
  }
}

/** The id the flow view gives a block appended to this list. */
function newBlockId(recipe: Recipe, listPath: (string | number)[]): string {
  const list = valueAt(markedFlow(recipe), listPath.join("."));
  const length = Array.isArray(list) ? list.length : list === undefined ? 0 : 1;
  return [...listPath, length].join(".");
}

/** "Löschen" of a step names what leaves the recipe with it. */
function removeNote(block: { id: string }): string | null {
  if (!props.draft) return null;
  const gone = onlyUsedIn(plainCopy(props.draft.recipe), block.id);
  if (gone.length === 0) return null;
  return t(
    "blueprints.own.removeNote",
    { names: gone.map((item) => t("blueprints.own.quoted", { name: item.name })).join(", ") },
    gone.length,
  );
}

/** Things of the recipe a value editor of this kind can take. */
function thingsFor(edit: ChipEdit): Ingredient[] {
  const kinds =
    edit.editor.type === "area" ? new Set(["area"]) : new Set(["entity", "target", "device"]);
  return props.recipe.ingredients.filter(
    (item) => THING_SELECTORS.has(item.selector.kind) && kinds.has(item.selector.kind),
  );
}

/** "Welche Zutat?": a thing of a step is an ingredient, never an entity of this home. */
function askThing({ edit, anchor }: { edit: ChipEdit; anchor: HTMLElement }): boolean {
  const draft = props.draft;
  if (!draft || (edit.editor.type !== "entity" && edit.editor.type !== "area")) return false;
  const options = [
    ...thingsFor(edit).map((item) => ({
      value: `in:${item.key}`,
      label: item.name,
      icon: "mdi-puzzle-outline",
    })),
    {
      value: "new",
      label: t("blueprints.own.newIngredient"),
      sub: t("blueprints.own.newIngredientSub"),
      isSubPlain: true,
      icon: "mdi-plus",
    },
  ];
  flowView.value?.openMenu({
    title: t("blueprints.own.whichIngredient", { what: edit.title }),
    options,
    anchor,
    onPick: (value) => {
      flowView.value?.close();
      const path = edit.path.join(".");
      if (value.startsWith("in:")) {
        own.useIngredientAt(draft, { path, key: value.slice(3) });
        marked.value = value.slice(3);
      } else {
        const key = own.newIngredientAt(draft, {
          path,
          name: edit.title || t("blueprints.own.thingName"),
          selector: thingSelector(edit),
        });
        marked.value = key;
        toasts.show({
          text: t("blueprints.own.newThing", { name: byKey.value.get(key)?.name ?? key }),
          tone: "info",
        });
        openWindowAt(`in:${key}`, { isNameFocused: true });
      }
    },
  });
  return true;
}

/** HA's selector for a new thing ingredient: what the step's field takes. */
function thingSelector(edit: ChipEdit) {
  const editor = edit.editor;
  if (editor.type === "area") return { kind: "area", options: {} };
  if (editor.type !== "entity") return { kind: "entity", options: {} };
  const isTarget = edit.path.at(-2) === "target";
  const filter = editor.domains.length > 0 ? { domain: editor.domains } : {};
  return isTarget
    ? { kind: "target", options: { entity: [filter] } }
    : {
        kind: "entity",
        options: { filter: [filter], ...(editor.isMultiple ? { multiple: true } : {}) },
      };
}

/** "Wert ändern" of a fixed value: the flow's own value editor at its place. */
function editFixedValue(): void {
  const fixed = windowFixed.value;
  if (!fixed) return;
  const chip = root.value?.querySelector<HTMLElement>(
    `[data-fixed="${CSS.escape(fixed.path)}"] .flow-block-chip`,
  );
  const anchor = chip ?? tileWindow.value?.anchor;
  tileWindow.value = null;
  if (anchor) flowView.value?.openEditor({ edit: fixed.edit, anchor });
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
