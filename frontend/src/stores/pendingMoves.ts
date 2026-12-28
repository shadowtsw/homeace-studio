import { ref, type Ref } from "vue";

import type { Entry } from "@/types/entry";
import type { ThingRef } from "@/utils/entries/listChanges";

export type FolderMove = ThingRef & { categoryPath: string | null };

/** Entries that stand in their new folder before HA answered, for the store that keeps them. */
export function createPendingMoves({
  entries,
  onPutBack,
}: {
  entries: Ref<Entry[]>;
  onPutBack: () => void;
}) {
  /** Shown in their new folder while the move is on its way (blass, with a spinner). */
  const pendingMoves = ref<string[]>([]);

  /** Shows the moves at once and marks the entries as moving. @returns Where they were. */
  function moveLocally(moves: readonly FolderMove[]): Map<string, string | null> {
    const before = new Map<string, string | null>();
    const targets = new Map(moves.map((move) => [move.entityId, move.categoryPath]));

    entries.value = entries.value.map((entry) => {
      if (!targets.has(entry.entityId)) return entry;
      before.set(entry.entityId, entry.categoryPath);
      return { ...entry, categoryPath: targets.get(entry.entityId) ?? null };
    });
    pendingMoves.value = [...pendingMoves.value, ...targets.keys()];

    return before;
  }

  function putBack({
    entityIds,
    before,
  }: {
    entityIds: readonly string[];
    before: Map<string, string | null>;
  }): void {
    entries.value = entries.value.map((entry) =>
      entityIds.includes(entry.entityId) && before.has(entry.entityId)
        ? { ...entry, categoryPath: before.get(entry.entityId) ?? null }
        : entry,
    );
    onPutBack();
  }

  function settleMoves(entityIds: readonly string[]): void {
    pendingMoves.value = pendingMoves.value.filter((id) => !entityIds.includes(id));
  }

  return { pendingMoves, moveLocally, putBack, settleMoves };
}
