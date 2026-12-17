import type { BlueprintRef } from "../repositories/blueprint.repository";

/** The key of an own blueprint's lock: its domain and main file. */
export function lockKey({ domain, path }: BlueprintRef): string {
  return `${domain}:${path}`;
}

/**
 * One write at a time per own blueprint (review 16.12., finding 19): saving a version, "Rückgängig",
 * deleting and moving an automation forward each read the history, write files and write the
 * history again. Two of them at once could freeze a stale state, write two copies or leave a copy
 * the history does not know. Tasks for the same key run one after another, in the order they came;
 * a failed one does not block the next. The same pattern as `FileOwnHistoryRepository.queued`,
 * one level up.
 */
export class OwnLock {
  private readonly queues = new Map<string, Promise<unknown>>();

  run<T>(key: string, task: () => Promise<T>): Promise<T> {
    const next = (this.queues.get(key) ?? Promise.resolve()).then(task);
    const settled = next.catch(() => undefined);
    this.queues.set(key, settled);
    // Forget a key once nothing waits on it any more
    void settled.then(() => {
      if (this.queues.get(key) === settled) this.queues.delete(key);
    });
    return next;
  }
}
