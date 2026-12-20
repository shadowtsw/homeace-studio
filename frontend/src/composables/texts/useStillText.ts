import { useI18n } from "vue-i18n";

import type { StillBlueprint } from "@/services/checkupService";
import { stepTitle } from "@/utils/blueprints/unfinishedWords";

import { useFlowTexts } from "./useFlowTexts";

/**
 * Why an automation stands still because of its blueprint: one line in the check-up card (`rows`),
 * or the whole sentence in the band above the flow (`banner`).
 */
export function useStillText(): (
  blueprint: StillBlueprint | undefined,
  place: "rows" | "banner",
) => string {
  const { t } = useI18n();
  const flowTexts = useFlowTexts();

  return (blueprint, place) => {
    if (!blueprint) {
      return t(place === "rows" ? "checkup.kinds.standStill" : "checkup.hints.standStill");
    }
    const { name, path, reason, step, detail = "" } = blueprint;
    return t(`checkup.${place}.standStill.${reason}`, {
      name,
      path,
      detail,
      step: step ? stepTitle({ step, titles: flowTexts.value.titles, catalog: null }) : "",
    });
  };
}
