import { defineStore } from "pinia";
import { ref } from "vue";

import { i18n } from "@/i18n";
import { deleteBlueprint, type BlueprintListRow } from "@/services/blueprintsService";
import { blockingUsers, canDeleteBlueprint, standingStill } from "@/utils/blueprints/blueprintList";

import { useBlueprintsStore } from "./blueprintsStore";
import { useCheckupStore } from "./checkupStore";
import { useMessagesStore } from "./messagesStore";
import { useOwnBlueprintStore } from "./ownBlueprintStore";
import { useToastStore } from "./toastStore";

/**
 * "Löschen" of a blueprint (review finding R36-12): from its head and from the list's context
 * menu, with the same question as deleting an entry. Greyed out with the reason while anything
 * runs on it; the backend checks again. An own blueprint takes its versions and the files of older
 * versions along.
 */
export const useBlueprintDeleteStore = defineStore("blueprintDelete", () => {
  const t = i18n.global.t;
  const blueprints = useBlueprintsStore();
  const toasts = useToastStore();
  const messages = useMessagesStore();

  /** The blueprint the question is open for. */
  const deleting = ref<BlueprintListRow | null>(null);
  const isBusy = ref(false);

  /** Why it cannot be deleted now ("Wird von 2 Automationen benutzt"); null when it can. */
  function whyNot(row: BlueprintListRow): string | null {
    const count = blockingUsers(row);
    if (count > 0) return t(`blueprints.delete.usedBy.${row.domain}`, { count }, count);
    // Flows on an older version whose file is gone stand still; the server refuses too (finding 18)
    const still = standingStill(blueprints.allRows, row);
    return still > 0
      ? t(`blueprints.delete.standStill.${row.domain}`, { count: still }, still)
      : null;
  }

  function ask(row: BlueprintListRow): void {
    if (!canDeleteBlueprint(row) || whyNot(row) !== null) return;
    deleting.value = row;
  }

  function cancel(): void {
    if (!isBusy.value) deleting.value = null;
  }

  /** Deletes it; a refusal (meanwhile used) keeps the question open with the list read again. */
  async function confirm(): Promise<void> {
    const row = deleting.value;
    if (!row) return;
    isBusy.value = true;
    try {
      await deleteBlueprint(row);
      deleting.value = null;
      blueprints.forget(row);
      useOwnBlueprintStore().forget(row);
      toasts.show({ text: t("toast.deleted", { name: row.name }) });
    } catch (error) {
      toasts.show({
        text: messages.textFor({ error, fallback: t("errors.actionFailed") }),
        tone: "error",
      });
    } finally {
      isBusy.value = false;
      await Promise.all([blueprints.load({ isChanged: true }), useCheckupStore().load()]);
    }
  }

  return { deleting, isBusy, whyNot, ask, cancel, confirm };
});
