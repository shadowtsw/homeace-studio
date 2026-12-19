import { computed, nextTick, ref, watch, type Ref } from "vue";

import type { RecipePlace } from "@/utils/blueprints/recipeFlow";
import { scrollToPlace } from "@/utils/scrollToPlace";

type UseRecipeShowOptions = {
  root: Readonly<Ref<HTMLElement | null>>;
  /** The marked ingredient. The page's model: it changes only after the page has rendered. */
  marked: Readonly<Ref<string | null>>;
  markedFixed: Readonly<Ref<string | null>>;
  places: Readonly<Ref<readonly RecipePlace[]>>;
  /** The step that holds a fixed value, by the value's path. */
  blockOfFixed: (path: string) => string | null;
  /** Opens what hides a step, before the jump to it (`useFlowSection`). */
  openAround: (blockId: string) => void;
};

/**
 * What a recipe page shows of the marked ingredient: its places in the flow, which of them is the
 * current one, and the jump to it (0.17.0, Fund 25). The jump asks for the place by the key it
 * was given: `marked` is a model of the page above and still holds the old ingredient in the very
 * moment a tile is clicked, so reading it there scrolled to the place of the one marked before.
 */
export function useRecipeShow({
  root,
  marked,
  markedFixed,
  places,
  blockOfFixed,
  openAround,
}: UseRecipeShowOptions) {
  /** Which place was picked, and of which ingredient: it holds only while that one is marked. */
  const pickedIndex = ref(-1);
  const pickedKey = ref<string | null>(null);
  /**
   * The current place of the marked ingredient; -1 before one was picked, and when another
   * ingredient was marked since (a click on a row of the list, "Noch offen: …", like a tile).
   */
  const placeIndex = computed(() => (pickedKey.value === marked.value ? pickedIndex.value : -1));
  /** A step shown from the share page (an action name, a formula): framed until something is marked. */
  const shownStep = ref<string | null>(null);

  watch([marked, markedFixed], ([key, path]) => {
    if (key || path) shownStep.value = null;
  });

  const placesOf = (key: string): RecipePlace[] =>
    places.value.filter((place) => place.key === key);
  const markedPlaces = computed(() => (marked.value ? placesOf(marked.value) : []));
  watch(marked, (key) => {
    // Another ingredient (or none) marked: a place picked earlier must not come back when this
    // one is marked again later. A click on a place sets its key first, so it stays.
    if (key !== pickedKey.value) forgetPlace();
  });
  /** The step the page points at; what folds it opens (`useFlowSection`). */
  const currentBlock = computed(() => {
    if (markedFixed.value) return blockOfFixed(markedFixed.value);
    return markedPlaces.value[placeIndex.value]?.blockId ?? shownStep.value;
  });

  /** After the page has drawn what the jump opened (folded steps around the place). */
  function scrollTo(selector: string): void {
    void nextTick(() => {
      const target = root.value?.querySelector(selector);
      if (target) scrollToPlace(target);
    });
  }

  /** Every jump opens the way, also a second one to a step the user folded away since. */
  function scrollToBlock(blockId: string): void {
    openAround(blockId);
    scrollTo(`[data-block-id="${CSS.escape(blockId)}"]`);
  }

  const hasPlace = (key: string): boolean => places.value.some((place) => place.key === key);

  /** A tile was clicked: marked only; no place is current and the flow does not move. */
  function forgetPlace(): void {
    pickedIndex.value = -1;
    pickedKey.value = null;
  }

  /** The first place of the ingredient is the current one: what folds it opens, nothing moves. */
  function pointAtFirst(key: string): RecipePlace | null {
    const [first] = placesOf(key);
    pickedIndex.value = first ? 0 : -1;
    pickedKey.value = first ? key : null;
    return first ?? null;
  }

  /** "Zur Stelle": the first place of the ingredient is the current one and comes into view. */
  function showIngredient(key: string): void {
    const first = pointAtFirst(key);
    if (first) scrollToBlock(first.blockId);
  }

  /** A fixed value was marked: the flow shows its step. */
  function showFixed(path: string): void {
    const blockId = blockOfFixed(path);
    if (blockId) scrollToBlock(blockId);
  }

  /** A step from the share page: framed until something is marked. */
  function showStep(blockId: string): void {
    shownStep.value = blockId;
    scrollToBlock(blockId);
  }

  /** A place in the flow was clicked: the index of that place among the ones of its ingredient. */
  function pickedPlace({ key, blockId }: RecipePlace): void {
    pickedIndex.value = placesOf(key).findIndex((place) => place.blockId === blockId);
    pickedKey.value = key;
  }

  /** ▲ ▼ in the window: from place to place, round. */
  function step(direction: number): void {
    const count = markedPlaces.value.length;
    if (count === 0) return;
    pickedIndex.value = (placeIndex.value + direction + count) % count;
    pickedKey.value = marked.value;
    const block = currentBlock.value;
    if (block) scrollToBlock(block);
  }

  return {
    placeIndex,
    shownStep,
    markedPlaces,
    currentBlock,
    scrollTo,
    hasPlace,
    forgetPlace,
    showIngredient,
    showFixed,
    showStep,
    pickedPlace,
    step,
  };
}
