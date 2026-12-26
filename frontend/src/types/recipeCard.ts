/** The three drop places of an own blueprint's card. */
export type RecipeZone = "required" | "optional" | "fixed";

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
