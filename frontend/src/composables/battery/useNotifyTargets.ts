import { useI18n } from "vue-i18n";

import type { NotifyChoice, NotifyTarget } from "@/services/batteryService";
import { isPhoneService, phoneName, targetKey } from "@/utils/battery/batteryNotify";

/** Names of the notification targets, alone and as a list ("HA-App auf iPhone und Benachrichtigung in HA"). */
export function useNotifyTargets() {
  const { t, locale } = useI18n();

  function targetLabel(choice: NotifyChoice): string {
    const { target } = choice;
    if (target.kind === "persistent") return t("battery.notify.targets.persistent");
    if (target.kind === "allPhones") return t("battery.notify.targets.allPhones");
    if (target.service === "notify.notify") return t("battery.notify.targets.default");
    if (isPhoneService(target)) {
      return t("battery.notify.targets.phone", { name: phoneName(choice.label) });
    }
    return t("battery.notify.targets.service", { name: choice.label });
  }

  /** The chosen targets in words, in the order of the choices. */
  function targetsText({
    targets,
    choices,
  }: {
    targets: readonly NotifyTarget[];
    choices: readonly NotifyChoice[];
  }): string {
    const keys = new Set(targets.map(targetKey));
    const labels = choices.filter((choice) => keys.has(targetKey(choice.target))).map(targetLabel);
    return new Intl.ListFormat(locale.value, { type: "conjunction" }).format(labels);
  }

  return { targetLabel, targetsText };
}
