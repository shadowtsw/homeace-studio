import { useI18n } from "vue-i18n";

import type { BatteryDevice, BatteryRule } from "@/services/batteryService";
import { useBatteryStore } from "@/stores/batteryStore";

const HOURS_PER_DAY = 24;

/** Texts the battery view and the hint in a flow share: durations, rules, device types. */
export function useBatteryTexts() {
  const { t } = useI18n();
  const battery = useBatteryStore();

  /** "12 Stunden", "1 Tag", "3 Tagen" (after "ab" / "seit"). */
  function durationText(hours: number): string {
    if (hours < HOURS_PER_DAY) {
      const rounded = Math.max(1, Math.round(hours));
      return t("battery.duration.hours", { count: rounded }, rounded);
    }
    const days = Math.floor(hours / HOURS_PER_DAY);
    return t("battery.duration.days", { count: days }, days);
  }

  /**
   * The value of a rule as people know it: the label or area name, the device type in words, the
   * typed text of "Name enthält".
   */
  function ruleValueText(rule: BatteryRule): string {
    const choices = battery.overview?.choices;
    if (rule.field === "name") return rule.value;
    if (rule.field === "label") {
      return choices?.labels.find((label) => label.id === rule.value)?.name ?? rule.value;
    }
    if (rule.field === "area") {
      return choices?.areas.find((area) => area.id === rule.value)?.name ?? rule.value;
    }
    return t(`battery.deviceTypes.${rule.value}`);
  }

  /** Why a device counts as silent: its rule, or the setting for all others. */
  function silentWhy(device: BatteryDevice): string {
    const duration = durationText(device.silentAfterHours);
    if (!device.silentRule) return t("battery.silentAfter", { duration });
    return t("battery.ruleWhy", {
      field: t(`battery.fields.${device.silentRule.field}`),
      value: ruleValueText(device.silentRule),
      duration,
    });
  }

  return { durationText, ruleValueText, silentWhy };
}
