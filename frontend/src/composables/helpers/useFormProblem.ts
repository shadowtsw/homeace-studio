import { useI18n } from "vue-i18n";

import { formatNumber } from "@/utils/formatNumber";
import type { FormCheck } from "@/utils/helpers/helperValueForm";

/** Why a button of the tab "Wert" cannot act, in words; null when it can. */
export function useFormProblem(): (options: {
  check: FormCheck;
  isCounter?: boolean;
  pattern?: string | null;
}) => string | null {
  const { t, locale } = useI18n();

  return ({ check, isCounter = false, pattern = null }) => {
    if (check.state === "ok" || check.state === "unchecked" || check.state === "checking") {
      return null;
    }
    if (check.state === "same") return t("helperValue.same");
    if (check.state === "empty") return t("helperValue.enterValue");

    const { code, limit } = check;
    if (code === "dateParts") return t("helperValue.enterValue");
    if (code === "number" && isCounter) return t("helperValue.problems.wholeNumber");

    return t(`helperValue.problems.${code}`, {
      limit: limit === undefined ? "" : formatNumber({ value: limit, locale: locale.value }),
      pattern: pattern ?? "",
    });
  };
}
