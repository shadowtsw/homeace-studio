import { useI18n } from "vue-i18n";

import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { TileNote } from "@/types/recipeCard";
import { helperIdOf } from "@/utils/blueprints/helperValues";

type HelperNote = (options: { ingredient: Ingredient | null; value: unknown }) => TileNote | null;

/**
 * The note of a value that a helper stands in for: what it holds right now ("aus dem Helfer, gerade
 * 21 °C"), or that a password helper keeps it hidden. Null for a fixed value.
 */
export function useHelperNote(): HelperNote {
  const { t } = useI18n();
  const lookups = useLookupsStore();

  return ({ ingredient, value }) => {
    const helperId = ingredient ? helperIdOf({ field: ingredient.field, value }) : null;
    const entity = helperId ? lookups.entities.find((item) => item.entityId === helperId) : null;
    if (!entity) return null;

    const held = entity.unit ? `${entity.state} ${entity.unit}` : entity.state;
    const state = entity.isStateHidden ? t("common.valueHidden") : held;
    const text = /^(binary_)?sensor\./.test(entity.entityId)
      ? t("blueprints.fill.sensorNow", { state })
      : t("blueprints.fill.helperNow", { state });
    return { text, isWarning: false };
  };
}
