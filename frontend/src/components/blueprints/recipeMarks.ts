import type { InjectionKey, Ref } from "vue";

import type { ChipEdit } from "@/types/editor";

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

  // ---- An own blueprint being edited (scenes B, E, E2) ----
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
};

export const RECIPE_MARKS: InjectionKey<RecipeMarks> = Symbol("recipeMarks");
