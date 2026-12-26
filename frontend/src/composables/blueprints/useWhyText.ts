import { useI18n } from "vue-i18n";

import type { PlanWhy, RunSetting } from "@/types/ownPlan";

/** The sentence below `blueprints.why` for each key beside the steps (0.17.3, Fund 79 and 93). */
const RUN_SETTING_KEY: Record<RunSetting, string> = {
  max: "runMax",
  mode: "runMode",
  max_exceeded: "runMaxExceeded",
  trace: "trace",
  initial_state: "initialState",
  icon: "icon",
  fields: "fields",
};

/**
 * Why HA would not run an automation, in the app's words, when HomeAce found it itself: a run setting
 * or another key beside the steps HA does not take (0.17.3, Fund 79 and 93), a helper for a value a
 * trigger reads (Fund 83; HA's own words are English). Null for anything else, a key this browser
 * does not know included; the caller then shows HA's reason. Used by the version dialog's rows, the
 * head while filling in and "Bisherige ersetzen …".
 */
export function useWhyText(): (why: PlanWhy | undefined) => string | null {
  const { t } = useI18n();

  return (why) => {
    if (!why) return null;
    const quoted = t("blueprints.own.quoted", { name: why.name });
    if (why.kind === "fixedOnly") return t("blueprints.why.fixedOnly", { name: quoted });
    const key = Object.hasOwn(RUN_SETTING_KEY, why.setting) ? RUN_SETTING_KEY[why.setting] : null;
    return key && t(`blueprints.why.${key}`, { name: quoted, value: why.value });
  };
}
