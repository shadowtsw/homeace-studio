import { useI18n } from "vue-i18n";

import type { TriggerIdTexts } from "@/utils/flow/toDisplayFlow";

/** The texts about trigger IDs, for the chips (`toDisplayFlow`) and the lines of their window. */
export function useTriggerIdTexts(): TriggerIdTexts & { taken: (sentences: string[]) => string } {
  const { t } = useI18n();
  const quoted = (text: string): string => t("flow.triggerId.quoted", { text });
  const listed = (texts: string[]): string => [...new Set(texts.map(quoted))].join(", ");

  return {
    quoted,
    none: (id) => t("flow.triggerId.none", { id }),
    follow: (count) => t("flow.triggerId.follow", { count }, count),
    usedBy: (count) => t("flow.triggerId.usedBy", { count }, count),
    formulaKeeps: (ids) => t("flow.triggerId.formulaKeeps", { ids: listed(ids) }, ids.length),
    inDefaults: (places) =>
      t("flow.triggerId.inDefaults", { names: listed(places) }, places.length),
    ownStepsElsewhere: (places) => t("flow.triggerId.ownStepsElsewhere", { names: listed(places) }),
    taken: (sentences) => t("flow.triggerId.taken", { names: listed(sentences) }, sentences.length),
  };
}
