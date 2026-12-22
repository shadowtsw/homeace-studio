import type { Component, InjectionKey, Ref } from "vue";

import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import type { ChipEdit, DisplayBlock } from "@/types/editor";

/**
 * What a blueprint page hands down to the blocks of its flow (0.17 scene A2): which ingredient is
 * marked, which of its places is the current one, and what a click on a place does. Without it the
 * blocks show a normal flow.
 */
export type RecipeMarks = {
  /** The marked ingredient's key; its places light up. */
  marked: Ref<string | null>;
  /** The block of the current place ("2 von 5 Stellen"); it gets a frame. */
  currentBlock: Ref<string | null>;
  /** A place was clicked: mark its ingredient, this block is the current place. */
  pick: (options: { key: string; blockId: string }) => void;
  /** The ingredient's name, for the inputs of a formula. */
  nameOf: (key: string) => string;
  /**
   * What a place shows while filling in or changing values (A3, A4): the value, or null for the
   * ingredient's name. Absent while only looking.
   */
  valueText?: (key: string) => string | null;
  /** The ingredient still needs a value (filling in): its places show it. */
  isOpen?: (key: string) => boolean;
  /**
   * Filling in or changing values (0.17 point 6): a place for own steps holds this lane, the app's
   * flow editor on the steps of that place. Absent while only looking or editing a blueprint.
   */
  slotLane?: Component;

  // #region An own blueprint being edited (scenes B, E, E2)
  /** Places carry the context menu and can be dragged into the recipe. */
  isAuthoring?: boolean;
  /** A press on a place (`in:<key>` / `fx:<path>`) that may become a drag. */
  pressPlace?: (event: PointerEvent, place: string) => void;
  /** A value at this path is a fixed one the recipe lists under "Fest eingestellt". */
  isFixed?: (path: string) => boolean;
  /** The fixed value still needs one (saving waits). */
  isFixedMissing?: (path: string) => boolean;
  /** The fixed value marked in the card. */
  markedFixed?: Ref<string | null>;
  /** A fixed value was clicked: its tile is marked (the flow editor opens its value too). */
  pickFixed?: (options: { path: string; blockId: string }) => void;
  /**
   * A thing of a step was clicked: "welche Zutat?" instead of an entity of this home. True when it
   * took the click.
   */
  askThing?: (options: { edit: ChipEdit; anchor: HTMLElement }) => boolean;
  // #endregion An own blueprint being edited
};

export const RECIPE_MARKS: InjectionKey<RecipeMarks | null> = Symbol("recipeMarks");

/** What a place's lane needs from the page: the steps of a place and where a change goes. */
export type SlotSteps = {
  /** The key of the flow the places stand in ("Rückgängig", folded blocks). */
  flowId: () => string;
  /** The place's value as it is now (a list of steps, one step, or nothing). */
  valueOf: (key: string) => unknown;
  /** The new steps of a place; undefined leaves the value out (HA takes the default then). */
  set: (key: string, steps: unknown[] | undefined) => void;
  /** The ingredient of a place, for its selector. */
  ingredientOf: (key: string) => Ingredient | null;
  /**
   * What a place runs when nothing is set, in words ("Leer gelassen: „…““, 0.17-Fund 15); null
   * for an empty default.
   */
  defaultText?: (key: string) => string | null;
  /**
   * The steps a value holds in words, as the flow titles them (0.17.3): a place's tile names its
   * steps instead of counting them. `isAll` names every step (the hint on hovering); null for none.
   */
  stepsText?: (key: string, value: unknown, isAll?: boolean) => string | null;
  /** The blueprint's triggers as the page shows them, for a place for own triggers (Session 109). */
  triggersAround?: () => DisplayBlock[];
};

export const SLOT_STEPS: InjectionKey<SlotSteps> = Symbol("slotSteps");

/**
 * What a tile asks of its page about the flow (0.17.0, Fund 25): whether its ingredient has a place
 * there, and the jump to the first one. A tile never scrolls the flow by itself being clicked.
 */
export type TilePlaces = {
  has: (key: string) => boolean;
  jump: (key: string) => void;
  /** The recipe shown, for what a place means where it stands (an empty "solange", Fund 85 d). */
  recipe?: () => Recipe;
};

export const TILE_PLACES: InjectionKey<TilePlaces> = Symbol("tilePlaces");
