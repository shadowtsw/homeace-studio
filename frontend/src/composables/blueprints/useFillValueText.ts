import { computed, inject, type ComputedRef } from "vue";
import { useI18n } from "vue-i18n";

import { SLOT_STEPS } from "@/composables/blueprints/recipeMarks";
import { useThingText } from "@/composables/blueprints/useThingText";
import { useFlowTexts } from "@/composables/texts/useFlowTexts";
import { FIELD_KIND } from "@/core/blueprints/import/blueprintFormat";
import { isNoneChosen } from "@/core/blueprints/import/selectors";
import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import { useLookupsStore } from "@/stores/lookupsStore";
import { nameList } from "@/utils/blueprints/fillValues";
import { selectorWordKey, valueText } from "@/utils/blueprints/ingredientText";
import { optionNames } from "@/utils/blueprints/selectValues";
import { soleEntityId } from "@/utils/blueprints/targetValue";

type FillValueTextOptions = {
  ingredient: () => Ingredient;
  /** Names of entities, devices and areas, for the things taken. */
  names: () => Record<string, string>;
  isGiven: ComputedRef<boolean>;
  isRequired: ComputedRef<boolean>;
  /** What the field shows: the value, else the default. */
  shown: ComputedRef<unknown>;
};

/**
 * The words of a tile's value line while filling in (FillValue): the value, the hint on hovering,
 * the placeholder and the default.
 */
export function useFillValueText({
  ingredient,
  names,
  isGiven,
  isRequired,
  shown,
}: FillValueTextOptions) {
  const { t } = useI18n();
  const flowTexts = useFlowTexts();
  const thingText = useThingText();
  const lookups = useLookupsStore();
  /** The page's places for own steps (RecipeView), for what an empty one runs. */
  const slots = inject(SLOT_STEPS, null);

  /** A choice by its labels, several like things (two and "+ 2"); null for one with nothing ticked. */
  function choiceText(isFull = false): string | null {
    const own = ingredient();
    if (own.field !== FIELD_KIND.select) return null;
    if (isNoneChosen({ ...own, value: shown.value })) return t("blueprints.card.nothing");
    const names = optionNames({ ingredient: own, value: shown.value });
    const more = (count: number): string => t("blueprints.fill.more", { count });
    return names.length > 0 ? nameList({ names, isFull, more }) : null;
  }

  const text = computed(() => {
    const own = ingredient();
    const choice = choiceText();
    if (choice !== null) return choice;
    if (!isGiven.value && isRequired.value) return "";
    // A place left empty runs its default steps: say which (0.17-Fund 15, C)
    if (own.field === FIELD_KIND.slot && !isGiven.value) {
      const left = slots?.defaultText?.(own.key);
      if (left) return left;
    }
    if (own.field === FIELD_KIND.thing && isGiven.value) return thingText(shown.value);
    // A place names its steps as the flow titles them, not their count (0.17.3)
    const steps = own.field === FIELD_KIND.slot ? slots?.stepsText?.(own.key, shown.value) : null;
    if (steps) return steps;
    return valueText({
      ingredient: own,
      value: shown.value,
      entityNames: names(),
      texts: flowTexts.value,
      ownSteps: (count) => t("blueprints.fill.ownSteps", { count }, count),
      yamlLines: (count) => t("blueprints.fill.yamlLines", { count }, count),
    });
  });

  /**
   * The hint on hovering: all names of a thing or a choice, where the tile shows two and "+ 2"
   * (Fund 60), and every step of a place, where the tile names one and "und 2 weitere" (0.17.3).
   */
  const fullText = computed(() => {
    const own = ingredient();
    if (!isGiven.value) return "";
    if (own.field === FIELD_KIND.thing) return thingText(shown.value, true);
    if (own.field === FIELD_KIND.select) return choiceText(true) ?? "";
    if (own.field === FIELD_KIND.slot) return slots?.stepsText?.(own.key, shown.value, true) ?? "";
    return "";
  });

  /**
   * The ID of the entity a thing tile names alone, when another active entity has its full name
   * (0.17.3, same name twice). With several names in one text the tile stays as it is.
   */
  const sameNameId = computed(() => {
    if (ingredient().field !== FIELD_KIND.thing || !isGiven.value) return undefined;
    const id = soleEntityId(shown.value);

    return id && lookups.doubleNameIds.has(id) ? id : undefined;
  });

  const placeholder = computed(() =>
    isRequired.value ? t("blueprints.fill.missing") : t(selectorWordKey(ingredient())),
  );

  // A thing's default as the app names things: HA's `all` in its words too (Session 140)
  const defaultText = computed(() => {
    const own = ingredient();
    if (own.field === FIELD_KIND.thing) return thingText(own.default);
    return valueText({
      ingredient: own,
      value: own.default,
      entityNames: names(),
      texts: flowTexts.value,
    });
  });

  return { text, fullText, sameNameId, placeholder, defaultText };
}
