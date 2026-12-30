import { computed, type Ref } from "vue";

import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import { useBlueprintFillStore } from "@/stores/blueprintFillStore";
import {
  canBeFormula,
  defaultFormulaOf,
  formulaOf,
  isHiddenByField,
} from "@/utils/blueprints/formulaValues";

/**
 * The formula of a tile's value (0.18, Fund 161): its text, and whether a click opens the formula
 * window. Null while the value is typed (a text field must not turn into a button under the cursor),
 * and where no formula goes in but the field shows the text itself. Without a value it is the one of
 * the default (`isDefault`), which an empty field would hide.
 */
export function useFillFormula({
  ingredient,
  value,
  isGiven,
  isTyping,
}: {
  ingredient: () => Ingredient;
  value: () => unknown;
  isGiven: Ref<boolean>;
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
    if (isTyping.value) return null;
    const own = ingredient();
    const { field } = own;
    const text = isGiven.value ? formulaOf({ field, value: value() }) : defaultFormulaOf(own);
    if (text === null) return null;

    return canOpen.value || isHiddenByField(field, text) ? text : null;
  });

  return { formula, canOpen };
}
