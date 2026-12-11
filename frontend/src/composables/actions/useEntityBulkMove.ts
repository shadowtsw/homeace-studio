import { ref, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import {
  ENTITY_MOVE_STATUS,
  moveEntitiesToFolder,
  type EntityMoveStatus,
} from "@/services/editorService";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useMessagesStore } from "@/stores/messagesStore";
import { useMoveProgressStore } from "@/stores/moveProgressStore";
import { useStudioStore } from "@/stores/studioStore";
import { useToastStore } from "@/stores/toastStore";

/**
 * Entities per request (0.17.0, F4): the backend reads HA's registry once per packet, and the
 * folder's counter in the navigation moves on after each one.
 */
export const ENTITY_MOVE_PACKET = 20;

type EntityBulkMove = {
  /** The ticked entities waiting in the folder dialog; null while it is closed. */
  movingIds: Ref<string[] | null>;
  isBusy: Ref<boolean>;
  start: (entityIds: string[]) => void;
  cancel: () => void;
  /** Moves them into the folder (null: out of their folders), then unticks them. */
  move: (options: { entityIds: readonly string[]; categoryPath: string | null }) => Promise<void>;
};

/** Packets of `size`, in order. */
function packets<T>(items: readonly T[], size: number): T[][] {
  const result: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    result.push(items.slice(index, index + size));
  }
  return result;
}

/** Several ticked plain entities into one folder at once, or out of their folders. */
export function useEntityBulkMove(): EntityBulkMove {
  const { t } = useI18n();
  const lookups = useLookupsStore();
  const messages = useMessagesStore();
  const moves = useMoveProgressStore();
  const studio = useStudioStore();
  const toasts = useToastStore();

  const movingIds = ref<string[] | null>(null);
  const isBusy = ref(false);

  function reasonOf(status: EntityMoveStatus): string {
    return status === ENTITY_MOVE_STATUS.notInRegistry
      ? t("entityRow.hintNoFolder")
      : t("errors.actionFailed");
  }

  /** Only what really moved counts; what lay there already and what HA refused are named. */
  function report({
    categoryPath,
    moved,
    already,
    failed,
  }: {
    categoryPath: string | null;
    moved: number;
    already: number;
    failed: { count: number; reason: string };
  }): void {
    const parts: string[] = [];
    if (moved > 0) {
      parts.push(
        categoryPath
          ? t("toast.entitiesMoved", { count: moved, path: categoryPath }, moved)
          : t("toast.entitiesMovedOut", { count: moved }, moved),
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
    if (failed.count > 0) {
      toasts.show({
        text: t(
          "toast.entityMoveFailed",
          // The reasons are whole sentences; the message adds its own full stop
          { count: failed.count, reason: failed.reason.replace(/[.!]+\s*$/, "") },
          failed.count,
        ),
        tone: "error",
      });
    }
  }

  /** Nothing to move: they all lie there already (0.17.0, F5b: said, not silent). */
  function reportAllThere({
    entities,
    categoryPath,
  }: {
    entities: readonly { name: string }[];
    categoryPath: string | null;
  }): void {
    const count = entities.length;
    const only = entities[0];
    if (count === 0 || !only) return;
    const path = categoryPath ?? "";
    let text: string;
    if (count === 1) {
      text = categoryPath
        ? t("toast.alreadyIn", { name: only.name, path })
        : t("toast.alreadyOut", { name: only.name });
    } else {
      text = categoryPath
        ? t("toast.allAlreadyIn", { count, path }, count)
        : t("toast.allAlreadyOut", { count }, count);
    }
    toasts.show({ text });
  }

  async function move({
    entityIds,
    categoryPath,
  }: {
    entityIds: readonly string[];
    categoryPath: string | null;
  }): Promise<void> {
    // Only those that can have a folder; the ones there already are named in the message
    const movable = lookups.entities.filter(
      (entity) => entityIds.includes(entity.entityId) && entity.isInRegistry,
    );
    const toMove = movable.filter((entity) => entity.categoryPath !== categoryPath);
    let already = movable.length - toMove.length;
    // The dialog closes at once: the rows and the folder show the waiting
    movingIds.value = null;

    if (toMove.length === 0) {
      reportAllThere({ entities: movable, categoryPath });
      studio.setEntityChecked({ entityIds, isChecked: false });
      return;
    }

    const ids = toMove.map((entity) => entity.entityId);
    const run = moves.start({ target: categoryPath, ids });
    const failedIds: string[] = [];
    let moved = 0;
    let reason = "";
    isBusy.value = true;

    try {
      // One packet after another: two at once could both create the same new folder in HA
      for (const [index, packet] of packets(ids, ENTITY_MOVE_PACKET).entries()) {
        try {
          const results = await moveEntitiesToFolder({ entityIds: packet, categoryPath });
          for (const { entityId, status } of results) {
            if (status === ENTITY_MOVE_STATUS.moved) moved += 1;
            else if (status === ENTITY_MOVE_STATUS.unchanged) already += 1;
            else {
              failedIds.push(entityId);
              reason ||= reasonOf(status);
            }
          }
          moves.step(run, packet.length);
        } catch (error) {
          // HA or the connection refused the packet: the rest is not tried, all of it is named
          failedIds.push(...ids.slice(index * ENTITY_MOVE_PACKET));
          reason ||= messages.textFor({ error, fallback: t("errors.actionFailed") });
          break;
        }
      }

      // Read them again so list and tree show the new folders; the rows stay faded until then
      await lookups.loadEntities(true);
    } finally {
      moves.finish(run);
      isBusy.value = false;
    }

    // The refused ones stay ticked, to try again; everything else is done
    studio.setEntityChecked({
      entityIds: entityIds.filter((id) => !failedIds.includes(id)),
      isChecked: false,
    });
    report({ categoryPath, moved, already, failed: { count: failedIds.length, reason } });
  }

  return {
    movingIds,
    isBusy,
    start: (entityIds) => (movingIds.value = entityIds),
    cancel: () => (movingIds.value = null),
    move,
  };
}
