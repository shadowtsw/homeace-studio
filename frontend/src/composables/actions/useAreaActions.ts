import { ref, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import { createArea, deleteArea, updateArea } from "@/services/areasService";
import { useAreasStore } from "@/stores/areasStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useEntryAreasStore } from "@/stores/entryAreasStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useMessagesStore } from "@/stores/messagesStore";
import { MOVE_KIND, useMoveProgressStore } from "@/stores/moveProgressStore";
import { useStudioStore } from "@/stores/studioStore";
import { useToastStore } from "@/stores/toastStore";
import type { Entry } from "@/types/entry";
import { areaFilter } from "@/utils/entries/entryFilter";
import type { ThingRef } from "@/utils/entries/listChanges";
import { isSameTrimmed } from "@/utils/text";

type RenameAreaOptions = {
  areaId: string;
  name: string;
  /** True when it reverts a rename: then without another "Rückgängig". */
  isUndo?: boolean;
};

/** An entry and the own area it gets; null for none. */
type AreaMove = ThingRef & { areaId: string | null };

type AreaActions = {
  isBusy: Ref<boolean>;
  /** Creates or saves the area of the open dialog. */
  saveDraft: (options: { name: string; icon: string | null }) => Promise<void>;
  confirmDelete: () => Promise<void>;
  /** Renames an area in place (double click), with "Rückgängig" in the toast. */
  renameArea: (options: RenameAreaOptions) => Promise<void>;
  /** Gives entries an own area in HA; null takes it away (derived areas stay). */
  setOwnArea: (options: { entityIds: readonly string[]; areaId: string | null }) => Promise<void>;
};

/** Creating, changing and deleting areas, and giving entries one, with feedback as toasts. */
export function useAreaActions(): AreaActions {
  const { t } = useI18n();
  const areas = useAreasStore();
  const lookups = useLookupsStore();
  const entriesStore = useEntriesStore();
  const entryAreas = useEntryAreasStore();
  const studio = useStudioStore();
  const toasts = useToastStore();
  const messages = useMessagesStore();
  const moves = useMoveProgressStore();
  const isBusy = ref(false);

  async function run(action: () => Promise<void>): Promise<void> {
    isBusy.value = true;

    try {
      await action();
    } catch (error) {
      toasts.show({
        text: messages.textFor({ error, fallback: t("errors.actionFailed") }),
        tone: "error",
      });
    } finally {
      isBusy.value = false;
    }
  }

  function saveDraft({ name, icon }: { name: string; icon: string | null }): Promise<void> {
    const draft = areas.draft;
    if (!draft) return Promise.resolve();

    return run(async () => {
      if (draft.area) {
        // The name only when it changed: an old name from HA (a tab in it) never blocks a new icon
        const isRenamed = !isSameTrimmed(name, draft.area.name);
        const changes = isRenamed ? { name, icon } : { icon };
        const saved = await updateArea({ areaId: draft.area.areaId, changes });
        toasts.show({ text: t("areas.toast.saved", { name: saved.name }) });
        await lookups.load();
      } else {
        const created = await createArea({ name, icon });
        toasts.show({ text: t("areas.toast.created", { name: created.name }) });
        // The new area must be in the lists before a form selects it.
        await lookups.load();
        draft.onCreated?.(created);
      }

      areas.closeDraft();
      void entryAreas.load();
    });
  }

  function renameArea({ areaId, name, isUndo = false }: RenameAreaOptions): Promise<void> {
    const previous = lookups.areas.find((area) => area.areaId === areaId)?.name;
    if (!previous || previous === name) return Promise.resolve();

    return run(async () => {
      await updateArea({ areaId, changes: { name } });
      await lookups.load();
      void entryAreas.load();
      if (isUndo) toasts.show({ text: t("toast.undone") });
      else {
        toasts.show({
          text: t("toast.renamedFolder", { from: previous, to: name }),
          tone: "success",
          undo: () => {
            void renameArea({ areaId, name: previous, isUndo: true });
          },
        });
      }
    });
  }

  function confirmDelete(): Promise<void> {
    const area = areas.deleting;
    if (!area) return Promise.resolve();

    return run(async () => {
      await deleteArea(area.areaId);
      toasts.show({ text: t("areas.toast.deleted", { name: area.name }) });
      areas.closeDelete();
      if (studio.category === areaFilter(area.areaId)) studio.selectCategory(areaFilter(null));
      await Promise.all([lookups.load(), entriesStore.refresh()]);
      void entryAreas.load();
    });
  }

  // #region Giving areas
  /** The toast when nothing changed: said instead of doing nothing, never silent (Fund 48). */
  function showAllAlready({ known, areaId }: { known: readonly Entry[]; areaId: string | null }) {
    const name = lookups.areas.find((area) => area.areaId === areaId)?.name ?? "";
    const only = known[0];
    const count = known.length;
    let text: string;
    if (count === 1 && only) {
      text = areaId
        ? t("areas.toast.alreadyIn", { name: only.name, area: name })
        : t("areas.toast.alreadyNone", { name: only.name });
    } else {
      text = areaId
        ? t("areas.toast.allAlreadyIn", { count, area: name }, count)
        : t("areas.toast.allAlreadyNone", { count }, count);
    }
    toasts.show({ text });
  }

  /** One entry gets its own area (null: none); what HA refused with, or null when it worked. */
  async function giveArea({ areaId, ...ref }: AreaMove): Promise<{ error: unknown } | null> {
    try {
      await entriesStore.updateEntry({ ...ref, changes: { areaId } });
      return null;
    } catch (error) {
      return { error };
    }
  }

  /** Gives entries an own area (null: takes it away), as a run the rows and the area wait for. */
  function setOwnArea({
    entityIds,
    areaId,
  }: {
    entityIds: readonly string[];
    areaId: string | null;
  }): Promise<void> {
    // Only what really changes counts; the ones that have it already are named (Fund 48)
    const known = entriesStore.entries.filter((entry) => entityIds.includes(entry.entityId));
    const toChange = entityIds.filter((entityId) => {
      const entry = known.find((item) => item.entityId === entityId);
      return !entry || (entry.area?.areaId ?? null) !== areaId;
    });
    const already = entityIds.length - toChange.length;
    const meant = areas.refsForArea(toChange);
    areas.closeSetArea();

    if (toChange.length === 0) {
      showAllAlready({ known, areaId });
      studio.setChecked({ entityIds: [...entityIds], isChecked: false });
      return Promise.resolve();
    }

    return run(async () => {
      const failed: { entityId: string; error: unknown }[] = [];
      // Each one's own area before, for "Rückgängig" (0.17.0, Demo-Fund 4): back to its own one
      const back: AreaMove[] = [];
      const moveRun = moves.start({ target: areaId, ids: toChange, kind: MOVE_KIND.area });

      try {
        for (const ref of meant) {
          const { entityId } = ref;
          const before = known.find((entry) => entry.entityId === entityId);
          const refused = await giveArea({ ...ref, areaId });
          if (refused) failed.push({ entityId, error: refused.error });
          else if (before) back.push({ ...ref, areaId: before.area?.areaId ?? null });
          moves.step(moveRun, 1);
        }
        // The area view reads the areas of the rows from here: they leave it when all are done
        await entryAreas.load();
      } finally {
        moves.finish(moveRun);
      }

      reportDone({ done: toChange.length - failed.length, already, areaId, back });
      reportFailed(failed);
      // Those that failed stay ticked
      studio.setChecked({
        entityIds: entityIds.filter((id) => !failed.some((item) => item.entityId === id)),
        isChecked: false,
      });
    });
  }

  /** How many kept their area, with the first reason, as folders say it (`useEntryMoves`). */
  function reportFailed(failed: readonly { error: unknown }[]): void {
    const count = failed.length;
    if (count === 0) return;
    const reason = messages.textFor({
      error: failed[0]?.error,
      fallback: t("errors.actionFailed"),
    });
    toasts.show({ text: t("toast.moveFailed", { count, reason }, count), tone: "error" });
  }

  /** "3 Einträge liegen jetzt in X · 1 lag schon dort", with "Rückgängig" for what changed. */
  function reportDone({
    done,
    already,
    areaId,
    back,
  }: {
    done: number;
    already: number;
    areaId: string | null;
    back: readonly AreaMove[];
  }): void {
    const name = lookups.areas.find((area) => area.areaId === areaId)?.name ?? "";
    const parts: string[] = [];
    if (done > 0) {
      parts.push(
        areaId
          ? t("areas.toast.assigned", { count: done, name }, done)
          : t("areas.toast.unassigned", { count: done }, done),
      );
    }
    if (already > 0) {
      parts.push(
        areaId
          ? t("areas.toast.alreadyThere", { count: already }, already)
          : t("areas.toast.alreadyThereNone", { count: already }, already),
      );
    }
    if (parts.length === 0) return;
    toasts.show({
      text: parts.join(" · "),
      ...(done > 0 && back.length > 0 ? { undo: () => void restoreAreas(back) } : {}),
    });
  }

  /** "Rückgängig" after giving areas: every entry gets its own area of before (or none) again. */
  function restoreAreas(back: readonly AreaMove[]): Promise<void> {
    return run(async () => {
      const failed: { error: unknown }[] = [];
      // Area by area, with the same waiting as the run itself
      const groups = new Map<string | null, AreaMove[]>();
      for (const move of back) {
        groups.set(move.areaId, [...(groups.get(move.areaId) ?? []), move]);
      }
      const runs = [...groups].map(([target, entries]) => {
        const ids = entries.map(({ entityId }) => entityId);
        return { entries, id: moves.start({ target, ids, kind: MOVE_KIND.area }) };
      });

      try {
        // One row after the other, each counted in the run of its area
        const steps = runs.flatMap(({ entries, id }) => entries.map((entry) => ({ entry, id })));
        for (const { entry, id } of steps) {
          const refused = await giveArea(entry);
          if (refused) failed.push(refused);
          moves.step(id, 1);
        }
        await entryAreas.load();
      } finally {
        runs.forEach(({ id }) => moves.finish(id));
      }

      if (failed.length === 0) toasts.show({ text: t("toast.undone") });
      reportFailed(failed);
    });
  }
  // #endregion Giving areas

  return { isBusy, saveDraft, confirmDelete, setOwnArea, renameArea };
}
