import { useI18n } from "vue-i18n";

import { useWhyText } from "@/composables/blueprints/useWhyText";
import type { TrashRestored } from "@/services/versionsService";

/**
 * What "Wiederherstellen" in "Kürzlich gelöscht" says right after bringing an entry back. It comes
 * back also when it would not run as it is (0.17.3, Fund 80, owner 21.12.2026): then the sentence
 * says what to change, the check-up and the band in the automation keep saying it.
 */
export function useTrashRestoredText(): (back: TrashRestored, before: string) => string {
  const { t } = useI18n();
  const whyText = useWhyText();

  return (back, before) => {
    const { name, entityId, still } = back;
    if (still?.kind === "fixedOnly") {
      return t("versions.trash.restoredFixedOnly", { name, detail: still.name });
    }
    const why = whyText(still ?? undefined);
    if (why) return t("versions.trash.restoredStill", { name, why });
    return entityId === before
      ? t("versions.trash.restored", { name })
      : t("versions.trash.restoredNewId", { name, entityId, before });
  };
}
