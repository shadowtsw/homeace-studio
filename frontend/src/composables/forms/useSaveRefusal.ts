import { onScopeDispose } from "vue";
import { useI18n } from "vue-i18n";

import { isChangedInHa, isOtherEntry } from "@/services/api";
import { useEntriesStore } from "@/stores/entriesStore";
import { useMessagesStore } from "@/stores/messagesStore";
import { useStudioStore } from "@/stores/studioStore";
import { useToastStore } from "@/stores/toastStore";
import { isSameThing, type Listed } from "@/utils/entries/listChanges";

/**
 * The entry that was not saved, as it was when the save was sent. Without a name it is the one the
 * list has under the entity ID now.
 */
type Refusal = Pick<Listed, "entityId" | "registryId"> & {
  name?: string;
  error: unknown;
  /** For an error without a text of its own. */
  fallback?: string;
};

/**
 * What a refused "In HA speichern" says. HA answers after a moment, and the user may be at another
 * entry by then, or at another tab of the same one: that page would show a reason that is not about
 * it, and the save line that tells of a change in HA is no longer there. So the message names the
 * entry; its edits stay, with the dot in the list.
 *
 * `isNoted`: the save line of the open entry tells of a change in HA right now.
 */
export function useSaveRefusal({ isNoted = () => false }: { isNoted?: () => boolean } = {}) {
  const { t } = useI18n();
  const studio = useStudioStore();
  const entriesStore = useEntriesStore();
  const messages = useMessagesStore();
  const toasts = useToastStore();

  /** The form is closed ("Verlauf" instead of "Eigenschaften"), and its save line with it. */
  let isClosed = false;
  onScopeDispose(() => (isClosed = true));

  const isLeft = (entityId: string): boolean => isClosed || studio.selectedEntityId !== entityId;

  const entryOf = ({ entityId, name, registryId }: Refusal): Listed | undefined =>
    name === undefined
      ? entriesStore.entries.find((item) => item.entityId === entityId)
      : { entityId, name, registryId };

  /** The entity ID HA's list has for the entry now; null: it is gone. Without a list, the same. */
  function idNow(entry: Listed): string | null {
    const { entries } = entriesStore;
    if (entries.length === 0) return entry.entityId;
    return entries.find((item) => isSameThing(item, entry))?.entityId ?? null;
  }

  function show(refusal: Refusal): void {
    const { error, entityId } = refusal;
    const entry = entryOf(refusal);
    const now = entry ? idNow(entry) : entityId;
    // Gone in HA meanwhile: the list has said so, and that its edits are dropped
    if (now === null) return;

    const reason = messages.textFor({
      error,
      fallback: refusal.fallback ?? t("errors.actionFailed"),
    });
    if (now === entityId && !isLeft(entityId)) {
      toasts.show({ text: reason, tone: "error" });
      return;
    }

    const name = entry?.name ?? entityId;
    toasts.show({ text: t("save.leftNotSaved", { name }), detail: reason, tone: "error" });
  }

  /**
   * Someone changed the open entry in HA since it loaded, and nothing was saved: `showHa` takes over
   * what HA has now, the edits stay, and the save line says so instead of a message; saving again
   * overwrites it (0.17.0, Session 27). Where the save line cannot say it (`showHa` answers false or
   * HA does not answer, the entry was left, it said so before this save already) and for every other
   * reason, the message says it.
   *
   * What looks changed may be another entry that has the entity ID by now, while the page heard
   * nothing: so HA's list is read first, and the edits are with their entry again before anything is
   * shown to save over (0.18, Fund 132).
   */
  async function tell({
    showHa,
    ...refusal
  }: Refusal & { showHa: (entityId: string) => Promise<boolean> }): Promise<void> {
    const { entityId } = refusal;
    const entry = entryOf(refusal);
    const wasNoted = isNoted();
    if (isChangedInHa(refusal.error) || isOtherEntry(refusal.error)) {
      await entriesStore.refresh();
      // What HA has there is another entry's: never taken over, even when the list did not come
      const isStillIt = !isOtherEntry(refusal.error) && (!entry || idNow(entry) === entityId);
      if (isStillIt && !isLeft(entityId)) {
        const isSaid = await showHa(entityId).catch(() => false);
        if (isSaid && !wasNoted && !isLeft(entityId)) return;
      }
    }
    show({ ...refusal, ...entry });
  }

  return { show, tell };
}
