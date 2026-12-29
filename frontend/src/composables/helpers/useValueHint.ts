import { useI18n } from "vue-i18n";

import { formatNumber } from "@/utils/formatNumber";
import {
  shownValue,
  type HelperValueDraft,
  type TypedHelperValue,
} from "@/utils/helpers/helperValueForm";

/** The line below "Neuer Wert": the limits HA has, or how long a text may get. */
export function useValueHint(): (options: {
  current: TypedHelperValue;
  draft: HelperValueDraft;
}) => string | undefined {
  const { t, locale } = useI18n();
  const number = (value: number): string => formatNumber({ value, locale: locale.value });

  function limits(min: number | null, max: number | null): string | null {
    if (min !== null && max !== null) {
      return t("helperValue.range.both", { min: number(min), max: number(max) });
    }
    if (min !== null) return t("helperValue.range.from", { min: number(min) });

    return max === null ? null : t("helperValue.range.to", { max: number(max) });
  }

  function range(min: number | null, max: number | null, step: number | null): string | undefined {
    const steps = step === null ? null : t("helperValue.range.step", { step: number(step) });
    const parts = [limits(min, max), steps].filter(Boolean);

    return parts.length ? parts.join(", ") : undefined;
  }

  return ({ current, draft }) => {
    switch (current.kind) {
      case "input_number":
      case "counter":
        return range(current.min, current.max, current.step);
      case "input_text": {
        const count = [...shownValue(current, draft)].length;
        return t("helperValue.characters", { count, max: current.max });
      }
      default:
        return undefined;
    }
  };
}
