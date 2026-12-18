import { useI18n } from "vue-i18n";

import { defaultSteps } from "@/core/blueprints/recipe/ownEdit";
import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import { slotListKey, type SlotListKey } from "@/utils/blueprints/slotSteps";
import { deviceDomainsIn, toDisplayFlow } from "@/utils/flow/toDisplayFlow";
import { plainCopy } from "@/utils/plainCopy";

import { useFlowDisplayOptions } from "./useRecipeFlow";

/** At most this many steps are named; the rest is counted ("und 2 weitere"). */
const NAMED_STEPS = 2;

/**
 * Steps in words, the way the flow view titles them (0.17-Fund 15): the default of a place for own
 * steps ("Leer gelassen: „Skript … ausführen““), and what comes back when a place becomes fixed
 * steps again. Steps here hold no ingredient (a default cannot read one).
 */
export function useStepWords(stepsOf: () => unknown[]) {
  const { t } = useI18n();
  // Device blocks among the steps: their words come from HA
  const { options } = useFlowDisplayOptions({
    domainsOf: () => deviceDomainsIn({ actions: stepsOf() }),
  });

  /** The titles of the steps, top level only; `listKey`: what the place holds (conditions …). */
  function titlesOf(steps: unknown[], listKey: SlotListKey = "actions"): string[] {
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
    return flow[listKey].map((block) => block.title);
  }

  /** „Skript … ausführen“, „Licht an“ und 1 weiterer; "" for none. */
  function titlesText(titles: string[]): string {
    if (titles.length === 0) return "";
    const named = titles
      .slice(0, NAMED_STEPS)
      .map((title) => t("blueprints.own.quoted", { name: title }))
      .join(", ");
    const more = titles.length - NAMED_STEPS;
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

  return { titlesOf, titlesText, stepsText, leftEmptyText };
}
