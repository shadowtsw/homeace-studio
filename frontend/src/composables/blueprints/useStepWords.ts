import { useI18n } from "vue-i18n";

import { defaultSteps } from "@/core/blueprints/recipe/ownEdit";
import { listOfSteps } from "@/core/blueprints/recipe/placeSteps";
import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import {
  slotListKey,
  stepTargetOf,
  stepTitleOf,
  type SlotListKey,
} from "@/utils/blueprints/slotSteps";
import { deviceDomainsIn, toDisplayFlow } from "@/utils/flow/toDisplayFlow";
import { plainCopy } from "@/utils/plainCopy";

import { useFlowDisplayOptions } from "./useRecipeFlow";
import { useThingText } from "./useThingText";

/** At most this many steps are named; the rest is counted ("und 2 weitere"). */
const NAMED_STEPS = 2;
/** A place's tile names its first step only (owner's form, Fahrplan 0.17.3): „…“ und 2 weitere. */
const NAMED_ON_TILE = 1;

/**
 * Steps in words, the way the flow view titles them (0.17-Fund 15): the default of a place for own
 * steps ("Leer gelassen: „Skript … ausführen““), and what comes back when a place becomes fixed
 * steps again. Steps here hold no ingredient (a default cannot read one).
 */
export function useStepWords(stepsOf: () => unknown[]) {
  const { t } = useI18n();
  const thingText = useThingText();
  // Device blocks among the steps: their words come from HA
  const { options } = useFlowDisplayOptions({
    domainsOf: () => deviceDomainsIn({ actions: stepsOf() }),
  });

  /**
   * The titles of the steps, top level only; a scene's step by its scene (Fund 90), an action with a
   * target with it, as the app names targets: „Einschalten · Licht Keller, Licht Flur + 2“ (Fund 98;
   * `isFull`: every name, for the hint on hovering). `listKey`: what the place holds (conditions …).
   */
  function titlesOf(steps: unknown[], listKey: SlotListKey = "actions", isFull = false): string[] {
    const { entityNames, ...rest } = options.value;
    const flow = toDisplayFlow({
      ...rest,
      flow: {
        entityId: "",
        kind: "automation",
        config: { [listKey]: steps },
        entityNames,
        isEditable: false,
      },
    });
    return flow[listKey].map((block) => {
      const target = stepTargetOf(block);
      const things = target ? thingText(target, isFull) : "";
      const title = stepTitleOf(block);
      return things ? t("blueprints.own.slot.stepWithTarget", { title, things }) : title;
    });
  }

  /** „Skript … ausführen“, „Licht an“ und 1 weiterer; "" for none. `count`: how many are named. */
  function titlesText(titles: string[], count = NAMED_STEPS): string {
    if (titles.length === 0) return "";
    const named = titles
      .slice(0, count)
      .map((title) => t("blueprints.own.quoted", { name: title }))
      .join(", ");
    const more = titles.length - count;
    return more > 0 ? t("blueprints.own.slot.andMore", { steps: named, count: more }, more) : named;
  }

  /** Steps in words: their titles, as `titlesText` puts them. */
  function stepsText(steps: unknown[], listKey?: SlotListKey): string {
    return titlesText(titlesOf(steps, listKey));
  }

  /** "Leer gelassen: „…““: what a place runs when nothing is set (0.17-Fund 15, C); null for nothing. */
  function leftEmptyText(ingredient: Ingredient | undefined): string | null {
    const listKey = ingredient ? slotListKey(ingredient) : null;
    if (!ingredient || !listKey) return null;
    // A plain copy: the recipe is reactive, and the core copies with structuredClone
    const steps = stepsText(defaultSteps(plainCopy(ingredient)), listKey);
    return steps ? t("blueprints.own.slot.leftEmpty", { steps }) : null;
  }

  /**
   * The steps a place holds now, named as the flow titles them (0.17.3, owner 17.12.: „bei 20
   * platzhaltern wirds schwierig sich an alle zu erinnern“); `isAll` names every one. null for none.
   */
  function placeText(
    ingredient: Ingredient | undefined,
    value: unknown,
    isAll = false,
  ): string | null {
    const listKey = ingredient ? slotListKey(ingredient) : null;
    if (!listKey) return null;
    const titles = titlesOf(listOfSteps(plainCopy(value ?? null)), listKey, isAll);
    return titlesText(titles, isAll ? titles.length : NAMED_ON_TILE) || null;
  }

  return { titlesOf, titlesText, stepsText, leftEmptyText, placeText };
}
