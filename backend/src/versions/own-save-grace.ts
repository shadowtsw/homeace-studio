import type { VersionRef } from "./versions.model";

/** How long a save in HomeAce Studio keeps the compare after HA's reload from calling it "outside". */
export const OWN_SAVE_GRACE_MS = 15_000;

type GraceKey = Pick<VersionRef, "kind" | "key">;

/**
 * The grace of an own save: for 15 s after HomeAce Studio wrote an entry, the compare after HA's
 * reload skips it, so HomeAce's own write never becomes a version "outside". The one place that
 * starts, asks and ends it.
 *
 * Only a write starts it (0.17.3, Session 217): keeping the version before a write is no save, and
 * a write HA refuses ends the grace it started, so it never hides a change from outside that
 * follows.
 */
export class OwnSaveGrace {
  /** Storage keys HomeAce Studio just wrote, until this time (epoch ms). */
  private readonly until = new Map<string, number>();

  constructor(private readonly now: () => number) {}

  /** After a write that went through: the reload it causes is HomeAce's. */
  start(ref: GraceKey): void {
    this.until.set(keyOf(ref), this.now() + OWN_SAVE_GRACE_MS);
  }

  isActive(ref: GraceKey): boolean {
    const until = this.until.get(keyOf(ref));
    return until !== undefined && this.now() < until;
  }

  /**
   * Runs a write under the grace, also one of several steps that each make HA reload (moving onto
   * a blueprint saves three times). A write that fails ends the grace it started, unless another
   * write started a newer one meanwhile.
   */
  async during(ref: GraceKey, write: () => Promise<void>): Promise<void> {
    const key = keyOf(ref);
    const before = this.until.get(key);
    const mine = this.now() + OWN_SAVE_GRACE_MS;
    this.until.set(key, mine);
    try {
      await write();
    } catch (error) {
      if (this.until.get(key) === mine) {
        if (before === undefined) this.until.delete(key);
        else this.until.set(key, before);
      }
      throw error;
    }
  }
}

function keyOf(ref: GraceKey): string {
  return `${ref.kind}:${ref.key}`;
}
