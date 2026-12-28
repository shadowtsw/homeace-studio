import { computed } from "vue";
import { useI18n } from "vue-i18n";

import type { LabelFields } from "@/services/labelsService";
import { useEntriesStore } from "@/stores/entriesStore";
import { useLabelsStore } from "@/stores/labelsStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useMessagesStore } from "@/stores/messagesStore";
import { useToastStore } from "@/stores/toastStore";
import type { Label } from "@/types/entry";
import { refOf, type ThingRef } from "@/utils/entries/listChanges";
import { freeLabelColor } from "@/utils/labelColors";

/**
 * Managing labels with feedback: creating, changing and deleting them (with toasts and the
 * backend's error texts), giving one to several entries at once, and how many entries carry each.
 */
export function useLabelActions() {
  const { t } = useI18n();
  const store = useLabelsStore();
  const lookups = useLookupsStore();
  const entriesStore = useEntriesStore();
  const toasts = useToastStore();
  const messages = useMessagesStore();

  /** The toast with the reason; `before` it what worked, when several were to change. */
  function fail(error: unknown, before = ""): void {
    const reason = messages.textFor({ error, fallback: t("errors.actionFailed") });
    toasts.show({ text: before ? `${before} ${reason}` : reason, tone: "error" });
  }

  /** How many entries carry each label, for the numbers in the picker. */
  const counts = computed(() => {
    const result: Record<string, number> = {};
    for (const entry of entriesStore.entries)
      for (const label of entry.labels) result[label.labelId] = (result[label.labelId] ?? 0) + 1;
    return result;
  });

  /** A new label gets a colour no other label has, so it stands out until the user picks one. */
  async function create(name: string): Promise<Label | null> {
    try {
      const color = freeLabelColor(lookups.labels.map((label) => label.color));
      const label = await store.create({ name, color });
      toasts.show({ text: t("labels.toast.created", { name: label.name }) });
      return label;
    } catch (error) {
      fail(error);
      return null;
    }
  }

  async function update({
    labelId,
    fields,
  }: {
    labelId: string;
    fields: LabelFields;
  }): Promise<boolean> {
    try {
      const label = await store.update({ labelId, fields });
      toasts.show({ text: t("labels.toast.updated", { name: label.name }) });
      return true;
    } catch (error) {
      fail(error);
      return false;
    }
  }

  async function startDelete(label: Label): Promise<void> {
    try {
      await store.startDelete(label);
    } catch (error) {
      fail(error);
    }
  }

  async function confirmDelete(): Promise<void> {
    try {
      const label = await store.confirmDelete();
      if (label) toasts.show({ text: t("labels.toast.deleted", { name: label.name }) });
    } catch (error) {
      fail(error);
    }
  }

  /**
   * Mehrfachauswahl: when every ticked entry has the label, it is taken away from all; otherwise
   * every ticked entry gets it. Each entry keeps its other labels. One that HA refuses never stops
   * the rest; the toast says how many worked and why the first other one did not.
   */
  async function toggleOnEntries({
    labelId,
    refs,
  }: {
    labelId: string;
    refs: readonly ThingRef[];
  }): Promise<void> {
    // Who has it now
    const ownIds = new Map(refs.map(({ entityId, registryId }) => [entityId, registryId]));
    const entries = entriesStore.entries.filter((entry) => ownIds.has(entry.entityId));
    const hasLabel = (entry: (typeof entries)[number]): boolean =>
      entry.labels.some((label) => label.labelId === labelId);
    const isRemoving = entries.length > 0 && entries.every(hasLabel);

    // Change only those that differ, one after another
    const changing = entries.filter((entry) => (isRemoving ? hasLabel(entry) : !hasLabel(entry)));
    const errors: unknown[] = [];
    for (const entry of changing) {
      const otherIds = entry.labels.map((label) => label.labelId).filter((id) => id !== labelId);
      const labelIds = isRemoving ? otherIds : [...otherIds, labelId];
      // The one that was ticked: the list may have another entry under its ID by now
      const registryId = ownIds.get(entry.entityId) ?? entry.registryId;
      try {
        await entriesStore.updateEntry({ ...refOf(entry), registryId, changes: { labelIds } });
      } catch (error) {
        errors.push(error);
      }
    }

    const count = changing.length;
    if (errors.length > 0) {
      const done = t("entity.toast.bulkPartly", { done: count - errors.length, total: count });
      fail(errors[0], count > 1 ? done : "");
      return;
    }
    const name = lookups.labels.find((label) => label.labelId === labelId)?.name ?? labelId;
    toasts.show({
      text: isRemoving
        ? t("labels.toast.removedMany", { name, count }, count)
        : t("labels.toast.addedMany", { name, count }, count),
    });
  }

  return {
    counts,
    isBusy: computed(() => store.isBusy),
    deleting: computed(() => store.deleting),
    create,
    update,
    startDelete,
    confirmDelete,
    cancelDelete: store.cancelDelete,
    toggleOnEntries,
  };
}
