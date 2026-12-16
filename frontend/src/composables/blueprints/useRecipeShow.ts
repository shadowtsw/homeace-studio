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
}: UseRecipeShowOptions) {
  /** The current place of the marked ingredient; -1 before one was picked. */
  const placeIndex = ref(-1);
  /** A step shown from the share page (an action name, a formula): framed until something is marked. */
  const shownStep = ref<string | null>(null);
  /**
   * The lane a row was let go on the tile of (Fund 26): it shows for the view, unmarked, so the
   * list stays as it was (Fund 28); not framed, until the page points at something else.
   */
  const dropBlock = ref<string | null>(null);

  const placesOf = (key: string): RecipePlace[] =>
    places.value.filter((place) => place.key === key);
  const markedPlaces = computed(() => (marked.value ? placesOf(marked.value) : []));
  /** The step the page points at: its flow shows the folded steps around it open. */
  const currentBlock = computed(() => {
    if (markedFixed.value) return blockOfFixed(markedFixed.value);
    return markedPlaces.value[placeIndex.value]?.blockId ?? shownStep.value;
  });
  /** What the flow opens for (the folded "Ablauf", the folded steps around it): a drop's lane first. */
  const shownBlock = computed(() => dropBlock.value ?? currentBlock.value);
  // Another tile or fixed value marked: the drop's lane is no longer what the page points at
  watch([marked, markedFixed], () => (dropBlock.value = null), { flush: "sync" });

  /** After the page has drawn what the jump opened (folded steps around the place). */
  function scrollTo(selector: string): void {
    void nextTick(() => {
      const target = root.value?.querySelector(selector);
      if (target) scrollToPlace(target);
    });
  }

  const scrollToBlock = (blockId: string): void =>
    scrollTo(`[data-block-id="${CSS.escape(blockId)}"]`);

  const hasPlace = (key: string): boolean => places.value.some((place) => place.key === key);

  /** Something else is pointed at: the drop's lane is shown no longer for the view. */
  function point(index: number): void {
    placeIndex.value = index;
    dropBlock.value = null;
  }

  /** A tile was clicked: marked only; no place is current and the flow does not move. */
  function forgetPlace(): void {
    point(-1);
  }

  /** The first place of the ingredient is the current one: what folds it opens, nothing moves. */
  function pointAtFirst(key: string): RecipePlace | null {
    const [first] = placesOf(key);
    point(first ? 0 : -1);
    return first ?? null;
  }

  /**
   * A row let go on the tile of a place for own steps (Fund 26): its first lane shows (a folded
   * "Ablauf" and the steps around it open for the view), so the drop can reach it. Nothing is
   * marked and nothing moves: the list stays as the user left it (Fund 28).
   */
  function showForDrop(key: string): void {
    dropBlock.value =
      places.value.find((place) => place.key === key && place.isLane)?.blockId ?? null;
  }

  /** "Zur Stelle": the first place of the ingredient is the current one and comes into view. */
  function showIngredient(key: string): void {
    const first = pointAtFirst(key);
    if (first) scrollToBlock(first.blockId);
  }

  /** A fixed value was marked: the flow shows its step. */
  function showFixed(path: string): void {
    dropBlock.value = null;
    const blockId = blockOfFixed(path);
    if (blockId) scrollToBlock(blockId);
  }

  /** A step from the share page: framed until something is marked. */
  function showStep(blockId: string): void {
    dropBlock.value = null;
    shownStep.value = blockId;
    scrollToBlock(blockId);
  }

  /** A place in the flow was clicked: the index of that place among the ones of its ingredient. */
  function pickedPlace({ key, blockId }: RecipePlace): void {
    point(placesOf(key).findIndex((place) => place.blockId === blockId));
  }

  /** ▲ ▼ in the window: from place to place, round. */
  function step(direction: number): void {
    const count = markedPlaces.value.length;
    if (count === 0) return;
    point((placeIndex.value + direction + count) % count);
    const block = currentBlock.value;
    if (block) scrollToBlock(block);
  }

  return {
    placeIndex,
    shownStep,
    markedPlaces,
    currentBlock,
    shownBlock,
    scrollTo,
    hasPlace,
    forgetPlace,
    showForDrop,
    showIngredient,
    showFixed,
    showStep,
    pickedPlace,
    step,
  };
}
