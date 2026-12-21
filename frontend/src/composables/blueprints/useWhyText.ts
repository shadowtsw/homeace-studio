import { useI18n } from "vue-i18n";

import type { PlanWhy } from "@/types/ownPlan";

/**
 * Why HA would not run an automation, in the app's words, when HomeAce found it itself: a run setting
 * HA does not take (0.17.3, Fund 79), a helper for a value a trigger reads (Fund 83; HA's own words
 * are English). Null for anything else; the caller then shows HA's reason. Used by the version
 * dialog's rows, the head while filling in and "Bisherige ersetzen …".
 */
export function useWhyText(): (why: PlanWhy | undefined) => string | null {
  const { t } = useI18n();

  return (why) => {
    if (!why) return null;
    const quoted = t("blueprints.own.quoted", { name: why.name });
    if (why.kind === "fixedOnly") return t("blueprints.why.fixedOnly", { name: quoted });
    const { setting, value } = why;
    return t(setting === "max" ? "blueprints.why.runMax" : "blueprints.why.runMode", {
      name: quoted,
      value,
    });
  };
}
