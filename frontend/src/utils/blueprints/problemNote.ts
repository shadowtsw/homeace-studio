import type { TileNote } from "@/components/blueprints/recipe/RecipeTile.vue";
import { VALUE_PROBLEM } from "@/core/blueprints/form/formModel";

type Translate = (key: string) => string;

const PROBLEM_CODES: ReadonlySet<string> = new Set(Object.values(VALUE_PROBLEM));

/**
 * The line under a value that does not fit, on a tile of the filling in (`BlueprintFill`) and of an
 * entry's values (`useValueTiles`): every problem warns the same way, triangle and warn colour (the
 * warn frame comes from the tile's tone `wrong`). An unknown code says "wrong type".
 *
 * @example problemNote("wrongKind", t)
 *   // { text: "passt nicht zu dem, was erwartet wird", isWarning: true, icon: "mdi-alert-outline" }
 */
export function problemNote(code: string, t: Translate): TileNote {
  const known = PROBLEM_CODES.has(code) ? code : VALUE_PROBLEM.wrongType;
  return {
    text: t(`blueprints.fill.problems.${known}`),
    isWarning: true,
    icon: "mdi-alert-outline",
  };
}
