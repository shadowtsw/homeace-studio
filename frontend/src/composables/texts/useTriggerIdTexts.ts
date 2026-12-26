import { useI18n } from "vue-i18n";

import type { TriggerIdTexts } from "@/utils/flow/toDisplayFlow";

/** At most this many automations are named in a line; the rest is counted („und 2 weitere“). */
const NAMED_FLOWS = 2;

/** The texts about trigger IDs, for the chips (`toDisplayFlow`) and the lines of their window. */
export function useTriggerIdTexts(): TriggerIdTexts & { taken: (sentences: string[]) => string } {
  const { t } = useI18n();
  const quoted = (text: string): string => t("flow.triggerId.quoted", { text });
  const listed = (texts: string[]): string => [...new Set(texts.map(quoted))].join(", ");
  /** „Heizung Bad“, „Heizung Küche“ und 2 weitere. */
  const flowNames = (flows: string[]): string => {
    const named = listed(flows.slice(0, NAMED_FLOWS));
    const more = flows.length - NAMED_FLOWS;
    return more > 0 ? t("flow.triggerId.andMore", { names: named, count: more }, more) : named;
  };
  const about = (flows: string[], places: string[], id: string) => ({
    names: flowNames(flows),
    places: listed(places),
    id,
  });

  return {
    quoted,
    none: (id) => t("flow.triggerId.none", { id }),
    follow: (count) => t("flow.triggerId.follow", { count }, count),
    usedBy: (count) => t("flow.triggerId.usedBy", { count }, count),
    formulaKeeps: (ids) => t("flow.triggerId.formulaKeeps", { ids: listed(ids) }, ids.length),
    inDefaults: (places) =>
      t("flow.triggerId.inDefaults", { names: listed(places) }, places.length),
    ownStepsElsewhere: (places) => t("flow.triggerId.ownStepsElsewhere", { names: listed(places) }),
    ownAsks: (flows, places, id) =>
      t("flow.triggerId.ownAsks", about(flows, places, id), flows.length),
    ownReads: (flows, places, id) =>
      t("flow.triggerId.ownReads", about(flows, places, id), flows.length),
    allNames: (flows) => (flows.length > NAMED_FLOWS ? listed(flows) : ""),
    taken: (sentences) => t("flow.triggerId.taken", { names: listed(sentences) }, sentences.length),
  };
}
