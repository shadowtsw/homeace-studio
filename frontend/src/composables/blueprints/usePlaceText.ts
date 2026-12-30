import { useI18n } from "vue-i18n";

import { useFlowTexts } from "@/composables/texts/useFlowTexts";
import { FIELD_KIND } from "@/core/blueprints/import/blueprintFormat";
import { isNoneChosen } from "@/core/blueprints/import/selectors";
import { isEmptyValue } from "@/core/blueprints/import/tree";
import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import { valueText } from "@/utils/blueprints/ingredientText";

import { useFillNames } from "./useFillNames";
import { useThingText } from "./useThingText";

export type PlaceTextOptions = {
  ingredientOf: (key: string) => Ingredient | null;
  valueOf: (key: string) => unknown;
};

/**
 * What a place in the flow says about its ingredient, while filling in and in the entry; null keeps
 * the ingredient's name.
 */
export function usePlaceText({ ingredientOf, valueOf }: PlaceTextOptions) {
  const { t } = useI18n();
  const flowTexts = useFlowTexts();
  const names = useFillNames();
  const thingText = useThingText();

  return function placeText(key: string): string | null {
    const ingredient = ingredientOf(key);
    const value = valueOf(key);
    if (!ingredient) return null;
    // Nothing ticked on purpose says so, as its tile does (useFillValueText)
    if (isNoneChosen({ ...ingredient, value })) return t("blueprints.card.nothing");
    if (isEmptyValue(value)) return null;
    if (ingredient.field === FIELD_KIND.thing) return thingText(value) || null;
    return (
      valueText({
        ingredient,
        value,
        entityNames: names.value,
        texts: flowTexts.value,
        fromHelper: (name) => t("blueprints.fill.fromHelper", { name }),
        fromConditional: (count) => t("blueprints.conditional.cases", { count }),
        ownSteps: (count) => t("blueprints.fill.ownSteps", { count }, count),
        yamlLines: (count) => t("blueprints.fill.yamlLines", { count }, count),
      }) || null
    );
  };
}
