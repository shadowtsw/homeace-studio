import { useI18n } from "vue-i18n";

import type { OwnChange } from "@/utils/blueprints/ownChanges";

/** A change of an own blueprint in words ("„Helligkeit“ ist jetzt Pflicht"). */
export function useOwnChangeText() {
  const { t } = useI18n();

  return (change: OwnChange): string => {
    if (change.kind === "step") return t(`blueprints.own.change.step.${change.op}`);
    if (change.kind === "order") return t("blueprints.own.change.order");
    if (change.kind === "identity") return t(`blueprints.own.change.identity.${change.field}`);
    if (change.kind === "mode") {
      return t(`blueprints.own.change.mode.${change.domain}`, {
        mode: t(`flow.mode.${change.to}`),
      });
    }
    if (change.kind === "renamed") {
      return t("blueprints.own.change.renamed", { name: change.name, to: change.to });
    }
    return t(`blueprints.own.change.${change.kind}`, { name: change.name });
  };
}
