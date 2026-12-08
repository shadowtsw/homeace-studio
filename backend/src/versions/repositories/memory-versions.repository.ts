import { MAX_KEPT_RENAMES } from "../versions.constants";
import type { EntityRename, VersionHistory } from "../versions.model";
import {
  emptyHistory,
  type HistoryKey,
  type UpdateHistoryOptions,
  type VersionsRepository,
} from "./versions.repository";

/**
 * Versions in memory: the demo, and tests. Gone after a restart.
 *
 * @param maxHistories - At most this many entries keep versions; a new one beyond it pushes out the
 *   one longest in the trash (the demo, `DEMO_LIMITS`). Entries not in the trash always stay.
 */
export class MemoryVersionsRepository implements VersionsRepository {
  private readonly histories = new Map<string, VersionHistory>();
  private renames: EntityRename[] = [];
  private lastSeen: string | null = null;

  constructor(private readonly maxHistories = Number.POSITIVE_INFINITY) {}

  read(key: HistoryKey): Promise<VersionHistory | null> {
    const stored = this.histories.get(historyId(key));
    return Promise.resolve(stored ? structuredClone(stored) : null);
  }

  update({ ref, change }: UpdateHistoryOptions): Promise<VersionHistory> {
    const stored = this.histories.get(historyId(ref));
    const changed = change(stored ? structuredClone(stored) : emptyHistory(ref));
    if (!stored) this.makeRoom();
    this.histories.set(historyId(ref), structuredClone(changed));

    return Promise.resolve(changed);
  }

  listKeys(): Promise<HistoryKey[]> {
    return Promise.resolve(
      [...this.histories.values()].map(({ ref }) => ({ kind: ref.kind, key: ref.key })),
    );
  }

  remove(key: HistoryKey): Promise<void> {
    this.histories.delete(historyId(key));
    return Promise.resolve();
  }

  /** Forgets the entries longest in the trash until one more fits. */
  private makeRoom(): void {
    const trash = [...this.histories.entries()]
      .filter(([, history]) => history.deleted)
      .sort(([, a], [, b]) => (a.deleted?.at ?? "").localeCompare(b.deleted?.at ?? ""));

    while (this.histories.size >= this.maxHistories) {
      const oldest = trash.shift();
      if (!oldest) return;
      this.histories.delete(oldest[0]);
    }
  }

  readRenames(): Promise<EntityRename[]> {
    return Promise.resolve([...this.renames]);
  }

  addRename(entityRename: EntityRename): Promise<void> {
    this.renames = [...this.renames, entityRename].slice(-MAX_KEPT_RENAMES);
    return Promise.resolve();
  }

  readLastSeen(): Promise<string | null> {
    return Promise.resolve(this.lastSeen);
  }

  writeLastSeen(at: string): Promise<void> {
    this.lastSeen = at;
    return Promise.resolve();
  }
}

function historyId({ kind, key }: HistoryKey): string {
  return `${kind}:${key}`;
}
