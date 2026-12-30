import { computed, type Ref } from "vue";

import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import { useBlueprintFillStore } from "@/stores/blueprintFillStore";
import { canBeFormula, formulaOf, isHiddenByField } from "@/utils/blueprints/formulaValues";

/**
 * The formula of a tile's value (0.18, Fund 161): its text, and whether a click opens the formula
 * window. Null while the value is typed (a text field must not turn into a button under the cursor),
 * and where no formula goes in but the field shows the text itself.
 */
export function useFillFormula({
  ingredient,
  value,
  isTyping,
}: {
  ingredient: () => Ingredient;
  value: () => unknown;
  isTyping: Ref<boolean>;
}) {
  const fillStore = useBlueprintFillStore();

  /** The window works on the open session; the page of an own blueprint has none. */
  const canOpen = computed(() => {
    const { key } = ingredient();
    const recipe = fillStore.session?.recipe;
    const own = recipe?.ingredients.find((item) => item.key === key);

    return Boolean(recipe && own && canBeFormula({ recipe, ingredient: own }));
  });

  const formula = computed((): string | null => {
    const { field } = ingredient();
    const text = isTyping.value ? null : formulaOf({ field, value: value() });
    if (text === null) return null;

    return canOpen.value || isHiddenByField(field, text) ? text : null;
  });

  return { formula, canOpen };
}
