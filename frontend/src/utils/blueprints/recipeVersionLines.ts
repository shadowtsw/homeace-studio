import { INGREDIENT_ROLE, type Recipe } from "@/core/blueprints/recipe";
import { isInputRef, isRecord, type Raw } from "@/core/blueprints/tree";
import type { VersionLine } from "@/utils/versions/compareLines";

/**
 * The flow of a recipe for the compare view (E3 a): each `!input` place shows its ingredient's
 * name, as the recipe page does, instead of the input key.
 */
export function namedFlow(recipe: Recipe): Raw {
  const names = new Map(recipe.ingredients.map((item) => [item.key, item.name || item.key]));
  const named = (node: unknown): unknown => {
    if (isInputRef(node)) return names.get(node["!input"]) ?? node["!input"];
    if (Array.isArray(node)) return node.map(named);
    if (!isRecord(node)) return node;
    return Object.fromEntries(Object.entries(node).map(([key, value]) => [key, named(value)]));
  };
  return named(recipe.flow) as Raw;
}

export type IngredientWords = {
  title: string;
  required: string;
  optional: (fallback: string) => string;
};

/**
 * The recipe below the flow, ingredient by ingredient ("Zutat: Tür · Pflicht"), so a new required
 * ingredient shows as a line of its own. Keyed by the input key, so a renamed one reads "changed".
 */
export function ingredientLines(
  recipe: Recipe,
  { words, valueText }: { words: IngredientWords; valueText: (value: unknown) => string },
): VersionLine[] {
  return recipe.ingredients.map((item) => {
    const role =
      item.role === INGREDIENT_ROLE.required
        ? words.required
        : words.optional(valueText(item.default));
    return {
      key: `ingredient|${item.key}`,
      section: "about" as const,
      depth: 0,
      icon: "mdi-puzzle-outline",
      title: words.title,
      text: `${item.name || item.key} · ${role}`,
    };
  });
}
