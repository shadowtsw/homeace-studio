import { i18n } from "@/i18n";
import { thingListKey } from "@/utils/blueprints/ingredientText";
import type { SameNameWords } from "@/utils/blueprints/thingNames";

/** The words for things with the same name, in the UI language ("Floor lamp (Gerät)", "… 2"). */
export function sameNameWords(): SameNameWords {
  const { t } = i18n.global;
  return {
    kind: ({ kind, name }) =>
      kind === "device"
        ? t("blueprints.own.sameName.device", { name })
        : t("blueprints.own.sameName.area", { name }),
    area: ({ isDevice, name, area }) =>
      isDevice
        ? t("blueprints.own.sameName.deviceInArea", { name, area })
        : t("blueprints.own.sameName.inArea", { name, area }),
    number: ({ name, number }) => t("blueprints.own.sameName.numbered", { name, number }),
    list: ({ domain, count }) => t(thingListKey({ domain, isCounted: true }), { count }, count),
  };
}
