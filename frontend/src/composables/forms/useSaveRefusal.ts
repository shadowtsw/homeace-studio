import { onScopeDispose } from "vue";
import { useI18n } from "vue-i18n";

import { isChangedInHa } from "@/services/api";
import { useEntriesStore } from "@/stores/entriesStore";
import { useMessagesStore } from "@/stores/messagesStore";
import { useStudioStore } from "@/stores/studioStore";
import { useToastStore } from "@/stores/toastStore";

type Refusal = {
  error: unknown;
  /** The entry that was not saved. */
  entityId: string;
  /** For an error without a text of its own. */
  fallback?: string;
};

/**
 * What a refused "In HA speichern" says. HA answers after a moment, and the user may be at another
 * entry by then, or at another tab of the same one: that page would show a reason that is not about
 * it, and the save line that tells of a change in HA is no longer there. So the message names the
 * entry; its edits stay, with the dot in the list.
 */
export function useSaveRefusal() {
  const { t } = useI18n();
  const studio = useStudioStore();
  const entriesStore = useEntriesStore();
  const messages = useMessagesStore();
  const toasts = useToastStore();

  /** The form is closed ("Verlauf" instead of "Eigenschaften"), and its save line with it. */
  let isClosed = false;
  onScopeDispose(() => (isClosed = true));

  const isLeft = (entityId: string): boolean => isClosed || studio.selectedEntityId !== entityId;

  function show({ error, entityId, fallback = t("errors.actionFailed") }: Refusal): void {
    const reason = messages.textFor({ error, fallback });
    if (!isLeft(entityId)) {
      toasts.show({ text: reason, tone: "error" });
      return;
    }

    const entry = entriesStore.entries.find((item) => item.entityId === entityId);
    const name = entry?.name ?? entityId;
    toasts.show({ text: t("save.leftNotSaved", { name }), detail: reason, tone: "error" });
  }

  /**
   * Someone changed the open entry in HA since it loaded, and nothing was saved: `showHa` takes over
   * what HA has now, the edits stay, and the save line says so instead of a message; saving again
   * overwrites it (0.17.0, Session 27). Where the save line cannot say it (`showHa` answers false or
   * HA does not answer, the entry was left) and for every other reason, the message says it.
   */
  async function tell({
    showHa,
    ...refusal
  }: Refusal & { showHa: () => Promise<boolean> }): Promise<void> {
    if (isChangedInHa(refusal.error) && !isLeft(refusal.entityId)) {
      const isSaid = await showHa().catch(() => false);
      if (isSaid && !isLeft(refusal.entityId)) return;
    }
    show(refusal);
  }

  return { show, tell };
}
