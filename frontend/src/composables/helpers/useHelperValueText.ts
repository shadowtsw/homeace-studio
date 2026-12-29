import { useI18n } from "vue-i18n";

import type { AvailableHelperValue } from "@/core/helpers/helperValue";
import { useCurrentStateText } from "@/composables/texts/useCurrentStateText";
import { formatNumber, formatWithUnit } from "@/utils/formatNumber";

/** A value as the list shows the state: numbers in the UI language, HA's words for a timer. */
export function useHelperValueText(): (options: {
  entityId: string;
  current: AvailableHelperValue;
}) => string {
  const { t, locale } = useI18n();
  const currentStateText = useCurrentStateText();

  const percent = (value: string): string => t("common.percent", { value });
  const orWords = (text: string | null): string => {
    if (text === null) return t("helperValue.noValue");
    return text === "" ? t("helperValue.emptyText") : text;
  };

  return ({ entityId, current }) => {
    switch (current.kind) {
      case "input_number":
      case "counter": {
        const { now } = current;
        const unit = current.kind === "input_number" ? current.unit : null;
        if (now === null) return t("helperValue.noValue");
        return unit
          ? formatWithUnit({ value: now, unit, locale: locale.value, percent })
          : formatNumber({ value: now, locale: locale.value });
      }
      case "input_datetime": {
        const state = [current.date, current.time].filter(Boolean).join(" ");
        return state ? currentStateText({ entityId, state }) : t("helperValue.noValue");
      }
      case "timer":
        return current.now
          ? currentStateText({ entityId, state: current.now })
          : t("helperValue.noValue");
      default:
        return orWords(current.now);
    }
  };
}
