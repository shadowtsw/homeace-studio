import type { ComputedRef } from "vue";
import { useI18n } from "vue-i18n";

import type { TileNote, TileTone } from "@/types/recipeCard";
import { useFlowTexts } from "@/composables/texts/useFlowTexts";
import { FIELD_KIND } from "@/core/blueprints/import/blueprintFormat";
import { FIELD_STATE, type FormField } from "@/core/blueprints/form/formModel";
import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import type { Raw } from "@/core/blueprints/import/tree";
import { isNoneChosen } from "@/core/blueprints/import/selectors";
import { isEmptyValue } from "@/core/blueprints/import/tree";
import { valueText } from "@/utils/blueprints/ingredientText";
import { problemNote } from "@/utils/blueprints/problemNote";

import { useFillNames } from "./useFillNames";
import { useHelperNote } from "./useHelperNote";
import { useThingText } from "./useThingText";

export type ValueTilesOptions = {
  /** The values shown: the draft, else what HA has stored. */
  values: ComputedRef<Raw>;
  /** What HA has stored; null while it loads. */
  saved: ComputedRef<Raw | null>;
  fieldOf: (key: string) => FormField | null;
  ingredientOf: (key: string) => Ingredient | null;
};

/**
 * What the tiles of an entry made from a blueprint say (0.17 scene A4): wrong or missing, the
 * problem or what a helper holds right now, the value in a place, and "Geändert".
 */
export function useValueTiles({ values, saved, fieldOf, ingredientOf }: ValueTilesOptions) {
  const { t } = useI18n();
  const helperNote = useHelperNote();
  const flowTexts = useFlowTexts();
  const names = useFillNames();
  const thingText = useThingText();

  function toneOf(key: string): TileTone | null {
    if (fieldOf(key)?.state === FIELD_STATE.wrong) return "wrong";
    return fieldOf(key)?.state === FIELD_STATE.missing ? "missing" : null;
  }

  function noteOf(key: string): TileNote | null {
    const problem = fieldOf(key)?.problems[0];
    return problem
      ? problemNote(problem.code, t)
      : helperNote({ ingredient: ingredientOf(key), value: values.value[key] });
  }

  function placeText(key: string): string | null {
    const ingredient = ingredientOf(key);
    const value = values.value[key];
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
  }

  /** "Geändert": stored in the entry (even if equal to the default), changed now, or to look at. */
  function isMine(key: string): boolean {
    const state = fieldOf(key)?.state;
    return (
      Object.hasOwn(saved.value ?? {}, key) ||
      Object.hasOwn(values.value, key) ||
      state === FIELD_STATE.wrong ||
      state === FIELD_STATE.missing
    );
  }

  function isOpenPlace(key: string): boolean {
    return fieldOf(key)?.state === FIELD_STATE.missing;
  }

  return { names, toneOf, noteOf, placeText, isMine, isOpenPlace };
}
