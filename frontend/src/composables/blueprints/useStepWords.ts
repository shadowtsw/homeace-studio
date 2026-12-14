import { useI18n } from "vue-i18n";

import { deviceDomainsIn, toDisplayFlow } from "@/utils/flow/toDisplayFlow";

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

  /** The titles of the steps, top level only. */
  function titlesOf(steps: unknown[]): string[] {
    const { entityNames, ...rest } = options.value;
    const flow = toDisplayFlow({
      ...rest,
      flow: {
        entityId: "",
        kind: "automation",
        config: { actions: steps },
        entityNames,
        isEditable: false,
      },
    });
    return flow.actions.map((block) => block.title);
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
  function stepsText(steps: unknown[]): string {
    return titlesText(titlesOf(steps));
  }

  return { titlesOf, titlesText, stepsText };
}
