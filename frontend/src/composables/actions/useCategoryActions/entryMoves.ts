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

/**
 * Moving entries and plain entities into folders: one, or the ticked ones together. While a move
 * is on its way, its rows wait faded and locked, and the target folder counts (moveProgressStore).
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

    isBusy.value = true;
    const run = moves.start({ target: categoryPath, ids: [entityId] });

    try {
      await entriesStore.moveEntry({ entityId, categoryPath });
      const text = categoryPath
        ? t("toast.moved", { name: entry.name, path: categoryPath })
        : t("toast.movedOut", { name: entry.name });
      toasts.show({ text });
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
    const entity = lookups.entities.find((item) => item.entityId === entityId);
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
      toasts.show({
        text: categoryPath
          ? t("toast.entityMoved", { name, path: categoryPath })
          : t("toast.entityMovedOut", { name }),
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
      if (parts.length > 0) toasts.show({ text: parts.join(" · ") });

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
