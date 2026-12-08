import { MAX_KEPT_RENAMES } from "../versions.constants";
import type { EntityRename, VersionHistory } from "../versions.model";
import {
  emptyHistory,
  type HistoryKey,
  type UpdateHistoryOptions,
  type VersionsRepository,
} from "./versions.repository";

/** Limits of {@link MemoryVersionsRepository}; both unlimited when left out. */
export type MemoryVersionsLimits = {
  /**
   * At most this many entries keep versions; a new one beyond it pushes out the one longest in the
   * trash (the demo, `DEMO_LIMITS`). Entries not in the trash always stay.
   */
  maxHistories?: number;
  /**
   * All histories together, as the length of their JSON text. Beyond it the entries longest in the
   * trash drop out, then the oldest versions of the entry being saved, unnamed ones first; its
   * newest version always stays.
   */
  maxJsonLength?: number;
};

/** Versions in memory: the demo, and tests. Gone after a restart. */
export class MemoryVersionsRepository implements VersionsRepository {
  private readonly histories = new Map<string, VersionHistory>();
  /** The JSON length of each history, so the total needs no new count on every save. */
  private readonly lengths = new Map<string, number>();
  private renames: EntityRename[] = [];
  private lastSeen: string | null = null;
  private readonly maxHistories: number;
  private readonly maxJsonLength: number;

  constructor({ maxHistories, maxJsonLength }: MemoryVersionsLimits = {}) {
    this.maxHistories = maxHistories ?? Number.POSITIVE_INFINITY;
    this.maxJsonLength = maxJsonLength ?? Number.POSITIVE_INFINITY;
  }

  read(key: HistoryKey): Promise<VersionHistory | null> {
    const stored = this.histories.get(historyId(key));
    return Promise.resolve(stored ? structuredClone(stored) : null);
  }

  update({ ref, change }: UpdateHistoryOptions): Promise<VersionHistory> {
    const id = historyId(ref);
    const stored = this.histories.get(id);
    const changed = change(stored ? structuredClone(stored) : emptyHistory(ref));
    if (!stored) this.makeRoom({ keep: id });
    this.set(id, changed);
    this.fitSize(id);

    return Promise.resolve(structuredClone(this.histories.get(id) ?? changed));
  }

  listKeys(): Promise<HistoryKey[]> {
    return Promise.resolve(
      [...this.histories.values()].map(({ ref }) => ({ kind: ref.kind, key: ref.key })),
    );
  }

  remove(key: HistoryKey): Promise<void> {
    this.delete(historyId(key));
    return Promise.resolve();
  }

  private set(id: string, history: VersionHistory): void {
    this.histories.set(id, structuredClone(history));
    this.lengths.set(id, JSON.stringify(history).length);
  }

  private delete(id: string): void {
    this.histories.delete(id);
    this.lengths.delete(id);
  }

  private totalLength(): number {
    let total = 0;
    for (const length of this.lengths.values()) total += length;
    return total;
  }

  /** The entries in the trash, longest there first; `keep` never. */
  private trashOldestFirst(keep: string): string[] {
    return [...this.histories.entries()]
      .filter(([id, history]) => history.deleted && id !== keep)
      .sort(([, a], [, b]) => (a.deleted?.at ?? "").localeCompare(b.deleted?.at ?? ""))
      .map(([id]) => id);
  }

  /** Forgets the entries longest in the trash until one more fits. */
  private makeRoom({ keep }: { keep: string }): void {
    const trash = this.trashOldestFirst(keep);

    while (this.histories.size >= this.maxHistories) {
      const oldest = trash.shift();
      if (!oldest) return;
      this.delete(oldest);
    }
  }

  /** Brings all histories back under `maxJsonLength` after `id` changed (see the limits). */
  private fitSize(id: string): void {
    if (this.totalLength() <= this.maxJsonLength) return;

    for (const oldest of this.trashOldestFirst(id)) {
      this.delete(oldest);
      if (this.totalLength() <= this.maxJsonLength) return;
    }

    const history = this.histories.get(id);
    if (!history) return;
    const versions = [...history.versions];
    while (versions.length > 1 && this.totalLength() > this.maxJsonLength) {
      const unnamed = versions.slice(0, -1).findIndex((version) => version.name === undefined);
      versions.splice(unnamed === -1 ? 0 : unnamed, 1);
      this.set(id, { ...history, versions });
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
