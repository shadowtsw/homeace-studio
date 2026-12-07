import type { InjectionKey, Ref } from "vue";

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
};

export const RECIPE_MARKS: InjectionKey<RecipeMarks> = Symbol("recipeMarks");
