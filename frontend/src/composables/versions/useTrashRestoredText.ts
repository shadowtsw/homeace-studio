import { useI18n } from "vue-i18n";

import type { TrashRestored } from "@/services/versionsService";

/** The toast's words: the sentence, and a second line when HA gave the entry a new entity ID. */
export type RestoredText = { text: string; detail?: string };

/**
 * What "Wiederherstellen" in "Kürzlich gelöscht" says right after bringing an entry back. It comes
 * back also when a trigger of its blueprint reads a value it gives a helper (0.17.3, Fund 80, owner
 * 21.12.2026): on, never starting. The sentence says what to enter; the check-up and the band in the
 * automation keep saying it. A new entity ID from HA is never left out (owner 22.12.2026, C5: it can
 * break references): it is the second line, under either sentence.
 */
export function useTrashRestoredText(): (back: TrashRestored, before: string) => RestoredText {
  const { t } = useI18n();

  return ({ name, entityId, still }, before) => {
    const text =
      still?.kind === "fixedOnly"
        ? t("versions.trash.restoredFixedOnly", { name, detail: still.name })
        : t("versions.trash.restored", { name });
    return entityId === before
      ? { text }
      : { text, detail: t("versions.trash.restoredNewId", { entityId, before }) };
  };
}
