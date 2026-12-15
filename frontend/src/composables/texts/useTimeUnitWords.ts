import { computed, type ComputedRef } from "vue";
import { useI18n } from "vue-i18n";

import type { TimeUnitWords } from "@/utils/timeUnit";

/** The app's short words for units of time ("s", "min", "h", "d"), for `shownUnit`. */
export function useTimeUnitWords(): ComputedRef<TimeUnitWords> {
  const { t } = useI18n();
  return computed(() => ({
    days: t("flow.units.days"),
    hours: t("flow.units.hours"),
    minutes: t("flow.units.minutes"),
    seconds: t("flow.units.seconds"),
  }));
}
