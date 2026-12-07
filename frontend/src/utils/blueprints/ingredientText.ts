import { FIELD_KIND } from "@/core/blueprints/blueprintFormat";
import type { Ingredient } from "@/core/blueprints/recipe";
import { formatValue } from "@/utils/flow/formatValue";
import type { FlowTexts } from "@/utils/flow/toDisplayFlow";

/** Selector kinds with a word of their own; the others are named by their field kind. */
export const SELECTOR_WORDS = [
  "entity",
  "device",
  "area",
  "target",
  "floor",
  "label",
  "action",
  "condition",
  "trigger",
  "time",
  "date",
  "datetime",
  "duration",
  "number",
  "boolean",
  "text",
  "select",
  "color_rgb",
  "color_temp",
  "template",
  "object",
] as const;

const WORDS: ReadonlySet<string> = new Set(SELECTOR_WORDS);

/** The locale key of what an ingredient takes ("Entität", "Zahl", "Platz für eigene Schritte"). */
export function selectorWordKey(ingredient: Ingredient): string {
  const kind = ingredient.selector.kind;
  if (WORDS.has(kind)) return `blueprints.selector.${kind}`;
  return ingredient.field === FIELD_KIND.yaml
    ? "blueprints.selector.object"
    : "blueprints.selector.text";
}

/** Nothing given: no default, an empty text or an empty list. */
export function isEmptyValue(value: unknown): boolean {
  return (
    value === undefined ||
    value === null ||
    value === "" ||
    (Array.isArray(value) && value.length === 0)
  );
}

/** A value of an ingredient in words, the way the flow view shows values; "" for none. */
export function valueText({
  ingredient,
  value,
  entityNames,
  texts,
}: {
  ingredient: Ingredient;
  value: unknown;
  entityNames: Record<string, string>;
  texts: FlowTexts;
}): string {
  if (isEmptyValue(value)) return "";
  return formatValue({
    value,
    selector: { [ingredient.selector.kind]: ingredient.selector.options },
    entityNames,
    texts,
  });
}
