import { useI18n } from "vue-i18n";

import type { TrashRestored } from "@/services/versionsService";

/**
 * What "Wiederherstellen" in "Kürzlich gelöscht" says right after bringing an entry back. It comes
 * back also when a trigger of its blueprint reads a value it gives a helper (0.17.3, Fund 80, owner
 * 21.12.2026): on, never starting. The sentence says what to enter; the check-up and the band in the
 * automation keep saying it.
 */
export function useTrashRestoredText(): (back: TrashRestored, before: string) => string {
  const { t } = useI18n();

  return ({ name, entityId, still }, before) => {
    if (still?.kind === "fixedOnly") {
      return t("versions.trash.restoredFixedOnly", { name, detail: still.name });
    }
    return entityId === before
      ? t("versions.trash.restored", { name })
      : t("versions.trash.restoredNewId", { name, entityId, before });
  };
}
