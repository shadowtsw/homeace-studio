import { computed, type ComputedRef } from "vue";

import { FIELD_KIND } from "@/core/blueprints/import/blueprintFormat";
import { own } from "@/core/blueprints/import/tree";
import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import type { ValueEditor } from "@/types/editor";
import { hasLineBreak } from "@/utils/flow/lineBreak";

/**
 * The flow's window for a tile whose value has no room in a line (0.18, Fund 179): a text the
 * blueprint asks for over several lines, one that has a line break already (a one-line field would
 * drop it at the first key), and a formula. Null for every other value.
 */
export function useFillLongText({
  ingredient,
  shown,
}: {
  ingredient: () => Ingredient;
  /** What the tile shows: the value, else the default. */
  shown: ComputedRef<unknown>;
}): ComputedRef<ValueEditor | null> {
  return computed(() => {
    const { field, selector } = ingredient();
    if (field === FIELD_KIND.formula) return { type: "template" };
    if (field !== FIELD_KIND.text) return null;

    const isLong = own(selector.options, "multiline") === true || hasLineBreak(shown.value);
    return isLong ? { type: "text", isMultiline: true } : null;
  });
}
