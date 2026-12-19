import { defineStore } from "pinia";
import { computed, ref } from "vue";

/** Where a move goes: into a folder, or giving an own area (0.17.1, Fund 48). */
export const MOVE_KIND = { folder: "folder", area: "area" } as const;
export type MoveKind = (typeof MOVE_KIND)[keyof typeof MOVE_KIND];

/**
 * One move on its way: rows dragged or picked into one folder (null: out of their folders), or
 * given one area (target: its ID; null: without an own area).
 */
export type MoveRun = {
  id: number;
  kind: MoveKind;
  target: string | null;
  /** The rows that move; they stay faded with a spinner until the whole run is done. */
  ids: ReadonlySet<string>;
  total: number;
  done: number;
};

/**
 * Moves into folders that are still on their way (0.17.0, owner 11.12.: "dann passiert 3 sekunden
 * lang nichts"). The rows of a run stay faded with a spinner and locked until the whole run is done
 * (dummy 86, F1/F3); the target folder in the navigation shows "done / total" (F2). Entries and
 * plain entities alike. Giving areas waits the same way (0.17.1, Fund 48), and a run of either kind
 * makes every folder and area wait.
 */
export const useMoveProgressStore = defineStore("moveProgress", () => {
  const runs = ref<MoveRun[]>([]);
  let nextId = 1;

  /** Something moves right now: folders wait with their reason until it is done. */
  const isBusy = computed(() => runs.value.length > 0);

  function start({
    target,
    ids,
    kind = MOVE_KIND.folder,
  }: {
    target: string | null;
    ids: readonly string[];
    kind?: MoveKind;
  }): number {
    const id = nextId++;
    runs.value = [
      ...runs.value,
      { id, kind, target, ids: new Set(ids), total: ids.length, done: 0 },
    ];

    return id;
  }

  /** `count` more of the run are through (moved, already there or refused). */
  function step(id: number, count: number): void {
    runs.value = runs.value.map((run) =>
      run.id === id ? { ...run, done: Math.min(run.total, run.done + count) } : run,
    );
  }

  function finish(id: number): void {
    runs.value = runs.value.filter((run) => run.id !== id);
  }

  const runOf = (entityId: string): MoveRun | undefined =>
    runs.value.find((run) => run.ids.has(entityId));

  /** Where a moving row goes; undefined when it does not move. */
  function targetOf(entityId: string): string | null | undefined {
    return runOf(entityId)?.target;
  }

  /** What a moving row waits for; undefined when it does not move. */
  const kindOf = (entityId: string): MoveKind | undefined => runOf(entityId)?.kind;

  /** The runs into this folder (or giving this area), added up; null when none goes there. */
  function progressFor(
    target: string | null,
    kind: MoveKind = MOVE_KIND.folder,
  ): { done: number; total: number } | null {
    const into = runs.value.filter((run) => run.kind === kind && run.target === target);
    if (into.length === 0) return null;

    return {
      done: into.reduce((sum, run) => sum + run.done, 0),
      total: into.reduce((sum, run) => sum + run.total, 0),
    };
  }

  return {
    runs,
    isBusy,
    start,
    step,
    finish,
    isMoving: (entityId: string): boolean => runOf(entityId) !== undefined,
    targetOf,
    kindOf,
    progressFor,
  };
});
