import { INGREDIENT_ROLE, type Recipe } from "@/core/blueprints/recipe/recipe";
import { isInputRef, isRecord, type Raw } from "@/core/blueprints/import/tree";
import { markOf } from "@/utils/blueprints/recipeFlow";
import type { VersionLine } from "@/utils/versions/compareLines";

/** What a device block names: its device and its entity (HA reads them by ID only). */
const DEVICE_BLOCK_KEYS: ReadonlySet<string> = new Set(["device_id", "entity_id"]);

/**
 * The flow of a recipe for the compare view (E3 a): each `!input` place shows its ingredient's
 * name, as the recipe page does, instead of the input key. The device and entity of a device block
 * stay in the form of an ID (a marker), named through `placeNamesOf`: as plain words, the block
 * read "<unbekannte Entität>" (0.17 demo finding 5).
 */
export function namedFlow(recipe: Recipe): Raw {
  const names = new Map(recipe.ingredients.map((item) => [item.key, item.name || item.key]));
  const named = (node: unknown): unknown => {
    if (isInputRef(node)) return names.get(node["!input"]) ?? node["!input"];
    if (Array.isArray(node)) return node.map(named);
    if (!isRecord(node)) return node;
    const isDeviceBlock = "device_id" in node && typeof node.domain === "string";
    return Object.fromEntries(
      Object.entries(node).map(([key, value]) => [
        key,
        isDeviceBlock && DEVICE_BLOCK_KEYS.has(key) && isInputRef(value)
          ? markOf(value["!input"])
          : named(value),
      ]),
    );
  };
  return named(recipe.flow) as Raw;
}

/** The names of the markers `namedFlow` leaves in device blocks. */
export function placeNamesOf(recipe: Recipe): Record<string, string> {
  return Object.fromEntries(
    recipe.ingredients.map((item) => [String(markOf(item.key)), item.name || item.key]),
  );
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
