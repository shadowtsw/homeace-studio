import { useI18n } from "vue-i18n";

import type { StillBlueprint } from "@/services/checkupService";
import { stepTitle } from "@/utils/blueprints/unfinishedWords";

import { useFlowTexts } from "./useFlowTexts";

/**
 * Why an automation stands still because of its blueprint: one line in the check-up card (`rows`),
 * or the whole sentence in the band above the flow (`banner`). `isOn` false: switched off, the band
 * does not say "obwohl es an ist" (0.17.3, Fund 103).
 */
export function useStillText(): (
  blueprint: StillBlueprint | undefined,
  place: "rows" | "banner",
  isOn?: boolean,
) => string {
  const { t } = useI18n();
  const flowTexts = useFlowTexts();

  return (blueprint, place, isOn = true) => {
    if (!blueprint) {
      return t(place === "rows" ? "checkup.kinds.standStill" : "checkup.hints.standStill");
    }
    const { name, path, reason, step, detail = "" } = blueprint;
    const isOffNote = place === "banner" && reason === "fixedOnly" && !isOn;
    return t(`checkup.${place}.standStill.${isOffNote ? "fixedOnlyOff" : reason}`, {
      name,
      path,
      detail,
      step: step ? stepTitle({ step, titles: flowTexts.value.titles, catalog: null }) : "",
    });
  };
}
