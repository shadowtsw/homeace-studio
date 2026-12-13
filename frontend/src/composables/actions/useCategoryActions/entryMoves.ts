import { ref, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import { moveEntityToFolder } from "@/services/editorService";
import { useEntriesStore } from "@/stores/entriesStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useMessagesStore } from "@/stores/messagesStore";
import { useMoveProgressStore } from "@/stores/moveProgressStore";
import { useStudioStore } from "@/stores/studioStore";
import { useToastStore } from "@/stores/toastStore";
import type { EntityOption } from "@/types/editor";
import { byFolder, type MoveBack } from "@/utils/categories/moveBack";

/**
 * Moving entries and plain entities into folders: one, or the ticked ones together. While a move
 * is on its way, its rows wait faded and locked, and the target folder counts (moveProgressStore).
 * The message after a move offers "Rückgängig" (0.17.0, Demo-Fund 4): every row goes back to the
 * folder it came from, also when the ticked ones came from different folders.
 */
export function useEntryMoves({
  isBusy,
  showError,
}: {
  isBusy: Ref<boolean>;
  showError: (error: unknown) => void;
}) {
  const { t } = useI18n();
  const entriesStore = useEntriesStore();
  const lookups = useLookupsStore();
  const messages = useMessagesStore();
  const moves = useMoveProgressStore();
  const studio = useStudioStore();
  const toasts = useToastStore();

  const movingIds = ref<string[] | null>(null);
  const movingEntity = ref<EntityOption | null>(null);

  /** It lies there already: said instead of doing nothing (0.17.0, F5b). */
  function showAlreadyThere({ name, path }: { name: string; path: string | null }): void {
    toasts.show({
      text: path ? t("toast.alreadyIn", { name, path }) : t("toast.alreadyOut", { name }),
    });
  }

  /** What could not go back is named with the reason, like a failed move. */
  function reportBack(failed: readonly { error: unknown }[]): void {
    if (failed.length === 0) {
      toasts.show({ text: t("toast.undone") });
      return;
    }
    const reason = messages.textFor({
      error: failed[0]?.error,
      fallback: t("errors.actionFailed"),
    });
    toasts.show({
      text: t("toast.moveFailed", { count: failed.length, reason }, failed.length),
      tone: "error",
    });
  }

  /** "Rückgängig" after a move of entries: each one back into its own folder, folder by folder. */
  async function moveEntriesBack(back: readonly MoveBack[]): Promise<void> {
    isBusy.value = true;
    const failed: { entityId: string; error: unknown }[] = [];
    try {
      for (const [categoryPath, entityIds] of byFolder(back)) {
        const run = moves.start({ target: categoryPath, ids: entityIds });
        try {
          const result = await entriesStore.moveEntries({
            entityIds,
            categoryPath,
            onStep: () => moves.step(run, 1),
          });
          failed.push(...result.failed);
        } catch (error) {
          failed.push(...entityIds.map((entityId) => ({ entityId, error })));
        } finally {
          moves.finish(run);
        }
      }
    } finally {
      isBusy.value = false;
    }
    reportBack(failed);
  }

  /** "Rückgängig" after a move of plain entities: each one back into its own folder. */
  async function moveEntitiesBack(back: readonly MoveBack[]): Promise<void> {
    isBusy.value = true;
    const failed: { entityId: string; error: unknown }[] = [];
    // The rows wait until the entities are read again, as after the move itself
    const runs = back.map(({ entityId, categoryPath }) =>
      moves.start({ target: categoryPath, ids: [entityId] }),
    );
    try {
      for (const [index, { entityId, categoryPath }] of back.entries()) {
        try {
          await moveEntityToFolder({ entityId, categoryPath });
        } catch (error) {
          failed.push({ entityId, error });
        }
        moves.step(runs[index] ?? 0, 1);
      }
      await lookups.loadEntities(true);
    } finally {
      runs.forEach((run) => moves.finish(run));
      isBusy.value = false;
    }
    reportBack(failed);
  }

  async function moveEntry({
    entityId,
    categoryPath,
  }: {
    entityId: string;
    categoryPath: string | null;
  }): Promise<void> {
    const entry = entriesStore.entries.find((item) => item.entityId === entityId);
    if (!entry) return;
    if (entry.categoryPath === categoryPath) {
      showAlreadyThere({ name: entry.name, path: categoryPath });
      return;
    }
    const previous = entry.categoryPath;

    isBusy.value = true;
    const run = moves.start({ target: categoryPath, ids: [entityId] });

    try {
      await entriesStore.moveEntry({ entityId, categoryPath });
      const text = categoryPath
        ? t("toast.moved", { name: entry.name, path: categoryPath })
        : t("toast.movedOut", { name: entry.name });
      toasts.show({
        text,
        undo: () => void moveEntriesBack([{ entityId, categoryPath: previous }]),
      });
    } catch (error) {
      showError(error);
    } finally {
      moves.finish(run);
      isBusy.value = false;
    }
  }

  async function moveEntity({
    entityId,
    categoryPath,
  }: {
    entityId: string;
    categoryPath: string | null;
  }): Promise<void> {
    // A disabled entity can go into a folder too (Fund 8): it is among the disabled ones
    const entity = [...lookups.entities, ...lookups.disabledEntities].find(
      (item) => item.entityId === entityId,
    );
    if (!entity) return;
    // HA has no registry entry for it (then it cannot have a folder)
    if (!entity.isInRegistry) {
      toasts.show({ text: t("entityRow.hintNoFolder"), tone: "error" });
      return;
    }
    if (entity.categoryPath === categoryPath) {
      showAlreadyThere({ name: entity.name, path: categoryPath });
      movingEntity.value = null;
      return;
    }

    isBusy.value = true;
    const run = moves.start({ target: categoryPath, ids: [entityId] });

    try {
      // Move in HA, then read the entities again so list and tree show it
      await moveEntityToFolder({ entityId, categoryPath });
      await lookups.loadEntities(true);
      movingEntity.value = null;

      const name = entity.name;
      const previous = entity.categoryPath;
      toasts.show({
        text: categoryPath
          ? t("toast.entityMoved", { name, path: categoryPath })
          : t("toast.entityMovedOut", { name }),
        undo: () => void moveEntitiesBack([{ entityId, categoryPath: previous }]),
      });
    } catch (error) {
      showError(error);
    } finally {
      moves.finish(run);
      isBusy.value = false;
    }
  }

  async function moveEntries({
    entityIds,
    categoryPath,
  }: {
    entityIds: string[];
    categoryPath: string | null;
  }): Promise<void> {
    if (entityIds.length === 0) return;
    movingIds.value = null;

    // Only what really moves counts; the ones there already are named (0.17.0, F5)
    const known = entriesStore.entries.filter((entry) => entityIds.includes(entry.entityId));
    const toMove = known
      .filter((entry) => entry.categoryPath !== categoryPath)
      .map((entry) => entry.entityId);
    const already = known.length - toMove.length;

    if (toMove.length === 0) {
      const only = known[0];
      if (known.length === 1 && only) showAlreadyThere({ name: only.name, path: categoryPath });
      else if (known.length > 1) {
        const count = known.length;
        toasts.show({
          text: categoryPath
            ? t("toast.allAlreadyIn", { count, path: categoryPath }, count)
            : t("toast.allAlreadyOut", { count }, count),
        });
      }
      studio.setChecked({ entityIds, isChecked: false });
      return;
    }

    isBusy.value = true;
    const run = moves.start({ target: categoryPath, ids: toMove });

    try {
      const { failed } = await entriesStore.moveEntries({
        entityIds: toMove,
        categoryPath,
        onStep: () => moves.step(run, 1),
      });
      const moved = toMove.length - failed.length;
      // Where each moved one lay before: "Rückgängig" puts every one back there, not all into one
      const back = known
        .filter((entry) => toMove.includes(entry.entityId))
        .filter((entry) => !failed.some((item) => item.entityId === entry.entityId))
        .map((entry) => ({ entityId: entry.entityId, categoryPath: entry.categoryPath }));

      const parts: string[] = [];
      if (moved > 0) {
        parts.push(
          categoryPath
            ? t("toast.movedMany", { count: moved, path: categoryPath }, moved)
            : t("toast.movedOutMany", { count: moved }, moved),
        );
      }
      if (already > 0) {
        parts.push(
          categoryPath
            ? t("toast.alreadyThere", { count: already }, already)
            : t("toast.alreadyThereOut", { count: already }, already),
        );
      }
      if (parts.length > 0) {
        toasts.show({
          text: parts.join(" · "),
          ...(back.length > 0 ? { undo: () => void moveEntriesBack(back) } : {}),
        });
      }

      if (failed.length > 0) {
        const reason = messages.textFor({
          error: failed[0]?.error,
          fallback: t("errors.actionFailed"),
        });
        toasts.show({
          text: t("toast.moveFailed", { count: failed.length, reason }, failed.length),
          tone: "error",
        });
      }

      studio.setChecked({
        entityIds: entityIds.filter((id) => !failed.some((item) => item.entityId === id)),
        isChecked: false,
      });
    } finally {
      moves.finish(run);
      isBusy.value = false;
    }
  }

  return {
    moveEntry,
    movingIds,
    startMoveMany: (entityIds: string[]) => (movingIds.value = entityIds),
    cancelMoveMany: () => (movingIds.value = null),
    moveEntries,
    movingEntity,
    startMoveEntity: (entity: EntityOption) => (movingEntity.value = entity),
    cancelMoveEntity: () => (movingEntity.value = null),
    moveEntity,
  };
}
