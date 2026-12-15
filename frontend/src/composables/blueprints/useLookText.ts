import { useI18n } from "vue-i18n";

import { LOOK_KIND, type Look } from "@/core/blueprints/import/haveALook";

/** The line for one "Schau drauf" finding (a blueprint before it is imported or replaced). */
export function useLookText(): (look: Look) => string {
  const { t } = useI18n();

  return (look) => {
    switch (look.kind) {
      case LOOK_KIND.powerful:
        return t("blueprints.import.lookPowerful", { action: look.action });
      case LOOK_KIND.formula:
        return t("blueprints.import.lookFormula");
      case LOOK_KIND.webhook:
        return look.isFromInternet
          ? t("blueprints.import.lookWebhookInternet")
          : t("blueprints.import.lookWebhook");
      default:
        return t(`blueprints.import.lookKinds.${look.kind}`);
    }
  };
}
