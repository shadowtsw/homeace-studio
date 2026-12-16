import { computed, type ComputedRef } from "vue";
import { useI18n } from "vue-i18n";

import type { TileNote, TileTone } from "@/components/blueprints/recipe/RecipeTile.vue";
import { useFlowTexts } from "@/composables/texts/useFlowTexts";
import { FIELD_KIND } from "@/core/blueprints/import/blueprintFormat";
import { FIELD_STATE, VALUE_PROBLEM, type FormField } from "@/core/blueprints/form/formModel";
import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import type { Raw } from "@/core/blueprints/import/tree";
import { useBlueprintFillStore } from "@/stores/blueprintFillStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { thingText } from "@/utils/blueprints/fillValues";
import { helperIdOf } from "@/utils/blueprints/helperValues";
import { isEmptyValue } from "@/core/blueprints/import/tree";
import { valueText } from "@/utils/blueprints/ingredientText";

const PROBLEM_CODES: ReadonlySet<string> = new Set(Object.values(VALUE_PROBLEM));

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
 * problem or what a helper holds right now, the value in a place, and "Nur meine".
 */
export function useValueTiles({ values, saved, fieldOf, ingredientOf }: ValueTilesOptions) {
  const { t } = useI18n();
  const fillStore = useBlueprintFillStore();
  const lookups = useLookupsStore();
  const flowTexts = useFlowTexts();

  const names = computed<Record<string, string>>(() => ({
    ...Object.fromEntries(lookups.areas.map((area) => [area.areaId, area.name])),
    ...Object.fromEntries(fillStore.devices.map((device) => [device.deviceId, device.name])),
    ...lookups.entityNames,
  }));

  function toneOf(key: string): TileTone | null {
    if (fieldOf(key)?.state === FIELD_STATE.wrong) return "wrong";
    return fieldOf(key)?.state === FIELD_STATE.missing ? "missing" : null;
  }

  function noteOf(key: string): TileNote | null {
    const problem = fieldOf(key)?.problems[0];
    if (!problem) return helperNote(key, values.value[key]);
    const code = PROBLEM_CODES.has(problem.code) ? problem.code : VALUE_PROBLEM.wrongType;
    return { text: t(`blueprints.fill.problems.${code}`), isWarning: true };
  }

  function placeText(key: string): string | null {
    const ingredient = ingredientOf(key);
    const value = values.value[key];
    if (!ingredient || isEmptyValue(value)) return null;
    if (ingredient.field === FIELD_KIND.thing) {
      const more = (count: number) => t("blueprints.fill.more", { count });
      return thingText({ value, names: names.value, more }) || null;
    }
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

  /** A helper in place of the value: what it holds right now ("aus dem Helfer, gerade 21 °C"). */
  function helperNote(key: string, value: unknown): TileNote | null {
    const ingredient = ingredientOf(key);
    const helperId = ingredient ? helperIdOf({ field: ingredient.field, value }) : null;
    const entity = helperId ? lookups.entities.find((item) => item.entityId === helperId) : null;
    if (!entity) return null;
    const state = entity.unit ? `${entity.state} ${entity.unit}` : entity.state;
    return { text: t("blueprints.fill.helperNow", { state }), isWarning: false };
  }

  /** "Nur meine": stored in the entry (even if equal to the default), changed now, or to look at. */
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
