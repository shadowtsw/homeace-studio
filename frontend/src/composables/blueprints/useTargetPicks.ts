import { reactive, watch } from "vue";

import { startPicks, type TargetRow } from "@/utils/blueprints/versionTargets";

/**
 * The ticks of "Für welche Automationen soll Version N gelten?" (`VersionTargetDialog`). The rows
 * arrive after the plan; every row that can be is ticked at the start (`startPicks`).
 *
 * Rows read again while the dialog shows some (a save was refused because the file or its users
 * changed since the plan): the ticks the user set stay for every row that is still there, a new
 * row starts like at the start. So nothing typed is lost after an error (Session 146, point 3).
 * Rows that arrive after "loading" (null) always start fresh.
 */
export function useTargetPicks(rows: () => readonly TargetRow[] | null) {
  const picked = reactive(new Set<string>());

  watch(
    rows,
    (next, before) => {
      const known = new Set((before ?? []).map((row) => row.entityId));
      const kept = new Set([...picked].filter((id) => known.has(id)));
      const fresh = startPicks(next ?? []);
      picked.clear();
      for (const row of next ?? []) {
        // One that stands still always goes along, one that cannot be picked never does
        const isPicked = known.has(row.entityId)
          ? row.goesAlong || (row.canPick && kept.has(row.entityId))
          : fresh.has(row.entityId);
        if (isPicked) picked.add(row.entityId);
      }
    },
    { immediate: true },
  );

  function toggle(entityId: string): void {
    if (picked.has(entityId)) picked.delete(entityId);
    else picked.add(entityId);
  }

  function pickAll(): void {
    for (const row of rows() ?? []) if (row.canPick) picked.add(row.entityId);
  }

  /** All but those that stand still: they cannot stay (0.17.2, Fund 74). */
  function pickNone(): void {
    picked.clear();
    for (const row of rows() ?? []) if (row.goesAlong) picked.add(row.entityId);
  }

  return { picked, toggle, pickAll, pickNone };
}
