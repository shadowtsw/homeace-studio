import { sameConfig } from "./version-history";
import { versionKeyOf, type Version, type VersionRef } from "./versions.model";

/** How long a save in HomeAce Studio keeps the compare after HA's reload from calling it "outside". */
export const OWN_SAVE_GRACE_MS = 15_000;

type GraceKey = Pick<VersionRef, "kind" | "key">;

type DropsReadOptions = {
  ref: GraceKey;
  /** From `mark`, taken before reading HA. */
  mark: number;
  /** What the compare read from HA. */
  read: Record<string, unknown>;
  /** The versions as they are now, in the queued change. */
  versions: readonly Version[];
};

type Grace = {
  /** Epoch ms. */
  until: number;
  /** The number of the write that started it, see `startedSince`. */
  write: number;
  /** What HA stores after the write, once HomeAce Studio read it back; unknown while writing. */
  saved?: Record<string, unknown>;
};

/**
 * The grace of an own save: for 15 s after HomeAce Studio wrote an entry, the compare after HA's
 * reload skips it, so HomeAce's own write never becomes a version "outside". The one place that
 * starts, asks and ends it.
 *
 * Only a write starts it (0.17.3, Session 217): keeping the version before a write is no save, and
 * a write HA refuses ends the grace it started, so it never hides a change from outside that
 * follows. Once HomeAce read back what HA stores after the write, only that config is skipped: a
 * change in HA's editor a few seconds after the save is a version "outside" and never goes into
 * the next save in HomeAce (0.18, Session 218 Fund 4).
 */
export class OwnSaveGrace {
  private readonly graces = new Map<string, Grace>();
  /** Counts the writes, so a compare can tell whether one started after it read HA (Fund 5). */
  private writes = 0;

  constructor(private readonly now: () => number) {}

  /**
   * After a write that went through: the reload it causes is HomeAce's.
   *
   * @returns The number of this write, for `keepSaved`.
   */
  start(ref: GraceKey): number {
    const grace = this.begin();
    this.graces.set(versionKeyOf(ref), grace);
    return grace.write;
  }

  /**
   * HomeAce read back what HA stores after its write: from now on the grace skips only that config.
   * Does nothing when a newer write started meanwhile, or the grace is over.
   */
  keepSaved({
    ref,
    write,
    saved,
  }: {
    ref: GraceKey;
    write: number;
    saved: Record<string, unknown>;
  }) {
    const key = versionKeyOf(ref);
    const grace = this.graces.get(key);
    if (grace?.write === write && this.isActive(grace)) this.graces.set(key, { ...grace, saved });
  }

  /** Whether the compare skips this config: a write is still going on, or HA has what it wrote. */
  covers(ref: GraceKey, config: Record<string, unknown>): boolean {
    const grace = this.graces.get(versionKeyOf(ref));
    if (!grace || !this.isActive(grace)) return false;
    return grace.saved === undefined || sameConfig(grace.saved, config);
  }

  /** A mark taken before reading HA, for `startedSince`. */
  mark(): number {
    return this.writes;
  }

  /**
   * Whether an own write of this entry started after the mark: what a compare read from HA before
   * it may be the state the write replaced, never the newest version (Session 218 Fund 5). A write
   * that failed and gave back the grace before it does not count.
   */
  startedSince(ref: GraceKey, mark: number): boolean {
    const grace = this.graces.get(versionKeyOf(ref));
    return grace !== undefined && grace.write > mark;
  }

  /**
   * Whether a compare drops what it read from HA after the mark: an own write started since then
   * and a version holds that config already. A read no version holds stays, as `outside`, better
   * one version too many than a lost one: a writer without a version before ("Werte ändern" of a
   * blueprint automation, the battery notification) may have replaced it (Session 247 Fund 1).
   */
  dropsRead({ ref, mark, read, versions }: DropsReadOptions): boolean {
    if (!this.startedSince(ref, mark)) return false;
    return versions.some((version) => sameConfig(version.config, read));
  }

  /**
   * Runs a write under the grace, also one of several steps that each make HA reload (moving onto
   * a blueprint saves three times). A write that fails ends the grace it started, unless another
   * write started a newer one meanwhile.
   *
   * @returns The number of this write, for `keepSaved`.
   */
  async during(ref: GraceKey, write: () => Promise<void>): Promise<number> {
    const key = versionKeyOf(ref);
    const before = this.graces.get(key);
    const mine = this.begin();
    this.graces.set(key, mine);
    try {
      await write();
      return mine.write;
    } catch (error) {
      if (this.graces.get(key)?.write === mine.write) {
        if (before === undefined) this.graces.delete(key);
        else this.graces.set(key, before);
      }
      throw error;
    }
  }

  private begin(): Grace {
    this.writes++;
    return { until: this.now() + OWN_SAVE_GRACE_MS, write: this.writes };
  }

  private isActive(grace: Grace): boolean {
    return this.now() < grace.until;
  }
}
