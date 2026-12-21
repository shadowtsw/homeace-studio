import { useI18n } from "vue-i18n";

import type { PlanWhy } from "@/types/ownPlan";

/**
 * Why HA would not run an automation, in the app's words, when HomeAce found it itself (0.17.3, Fund
 * 79): a run setting HA does not take. Null for anything else; the caller then shows HA's reason.
 * Used by the version dialog's rows and by "Bisherige ersetzen …".
 */
export function useWhyText(): (why: PlanWhy | undefined) => string | null {
  const { t } = useI18n();

  return (why) => {
    if (why?.kind !== "runSetting") return null;
    const { setting, value, name } = why;
    const quoted = t("blueprints.own.quoted", { name });
    return t(setting === "max" ? "blueprints.why.runMax" : "blueprints.why.runMode", {
      name: quoted,
      value,
    });
  };
}
