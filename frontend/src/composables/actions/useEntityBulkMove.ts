import { ref, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import { useMeantIds } from "@/composables/actions/useMeantIds";
import { useKnownEntries } from "@/composables/detailTabs/useKnownEntries";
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
import { byFolder, type MoveBack } from "@/utils/categories/moveBack";
import { refOf, type ThingRef } from "@/utils/entries/listChanges";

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

/** What a run of packets did: moved, there already, refused (with the first reason). */
type SendResult = { movedIds: string[]; already: number; failedIds: string[]; reason: string };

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

  const { ids: movingIds, open, close, refsOf } = useMeantIds(useKnownEntries().entityOf);
  const isBusy = ref(false);

  function reasonOf(status: EntityMoveStatus): string {
    if (status === ENTITY_MOVE_STATUS.handedOn)
      return messages.catalog.ENTRY_HANDED_ON_MOVE ?? t("errors.actionFailed");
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
    undo,
  }: {
    categoryPath: string | null;
    moved: number;
    already: number;
    failed: { count: number; reason: string };
    /** "Rückgängig" in the message of what moved. */
    undo?: () => void;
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
    if (parts.length > 0) toasts.show({ text: parts.join(" · "), ...(undo ? { undo } : {}) });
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
    // Disabled ones too (Fund 8): a folder takes them
    const movable = [...lookups.entities, ...lookups.disabledEntities].filter(
      (entity) => entityIds.includes(entity.entityId) && entity.isInRegistry,
    );
    const toMove = movable.filter((entity) => entity.categoryPath !== categoryPath);
    const meant = refsOf(toMove.map((entity) => entity.entityId));
    // The dialog closes at once: the rows and the folder show the waiting
    close();

    if (toMove.length === 0) {
      reportAllThere({ entities: movable, categoryPath });
      studio.setEntityChecked({ entityIds, isChecked: false });
      return;
    }

    const ids = toMove.map((entity) => entity.entityId);
    const run = moves.start({ target: categoryPath, ids });
    isBusy.value = true;
    let result: SendResult;

    try {
      result = await sendInPackets({ refs: meant, categoryPath, run });
      // Read them again so list and tree show the new folders; the rows stay faded until then
      await lookups.loadEntities(true);
    } finally {
      moves.finish(run);
      isBusy.value = false;
    }

    const { movedIds, failedIds, reason } = result;
    // The refused ones stay ticked, to try again; everything else is done
    studio.setEntityChecked({
      entityIds: entityIds.filter((id) => !failedIds.includes(id)),
      isChecked: false,
    });
    // Where each moved one lay before: "Rückgängig" puts every one back there, not all into one
    const back = toMove
      .filter((entity) => movedIds.includes(entity.entityId))
      .map((entity) => ({ ...refOf(entity), categoryPath: entity.categoryPath }));
    report({
      categoryPath,
      moved: movedIds.length,
      already: movable.length - toMove.length + result.already,
      failed: { count: failedIds.length, reason },
      ...(back.length > 0 ? { undo: () => void moveBack(back) } : {}),
    });
  }

  /**
   * Sends `refs` into the folder, packet by packet; the folder's counter of `run` moves on. Reads
   * nothing again and leaves the run open: the rows wait until the caller has read them again.
   */
  async function sendInPackets({
    refs,
    categoryPath,
    run,
  }: {
    refs: readonly ThingRef[];
    categoryPath: string | null;
    run: number;
  }): Promise<SendResult> {
    const result: SendResult = { movedIds: [], already: 0, failedIds: [], reason: "" };

    // One packet after another: two at once could both create the same new folder in HA
    for (const [index, packet] of packets(refs, ENTITY_MOVE_PACKET).entries()) {
      try {
        const answers = await moveEntitiesToFolder({ entities: packet, categoryPath });
        for (const { entityId, status } of answers) {
          if (status === ENTITY_MOVE_STATUS.moved) result.movedIds.push(entityId);
          else if (status === ENTITY_MOVE_STATUS.unchanged) result.already += 1;
          else {
            result.failedIds.push(entityId);
            result.reason ||= reasonOf(status);
          }
        }
        moves.step(run, packet.length);
      } catch (error) {
        // HA or the connection refused the packet: the rest is not tried, all of it is named
        const rest = refs.slice(index * ENTITY_MOVE_PACKET);
        result.failedIds.push(...rest.map(({ entityId }) => entityId));
        result.reason ||= messages.textFor({ error, fallback: t("errors.actionFailed") });
        break;
      }
    }

    return result;
  }

  /**
   * "Rückgängig" (0.17.0, Demo-Fund 4): every entity back into the folder it came from, folder by
   * folder, never all into one.
   */
  async function moveBack(back: readonly MoveBack[]): Promise<void> {
    const failed = { count: 0, reason: "" };
    const groups = [...byFolder(back)];
    // Every row waits from the start until all are read again, each folder counts its own
    const runs = groups.map(([categoryPath, refs]) =>
      moves.start({ target: categoryPath, ids: refs.map(({ entityId }) => entityId) }),
    );
    isBusy.value = true;
    try {
      for (const [index, [categoryPath, refs]] of groups.entries()) {
        const result = await sendInPackets({ refs, categoryPath, run: runs[index] ?? 0 });
        failed.count += result.failedIds.length;
        failed.reason ||= result.reason;
      }
      await lookups.loadEntities(true);
    } finally {
      runs.forEach((run) => moves.finish(run));
      isBusy.value = false;
    }

    if (failed.count === 0) toasts.show({ text: t("toast.undone") });
    else report({ categoryPath: null, moved: 0, already: 0, failed });
  }

  return {
    movingIds,
    isBusy,
    start: open,
    cancel: close,
    move,
  };
}
