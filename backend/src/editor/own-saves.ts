import { fingerprintOf } from "src/common/utils/same-config";

/**
 * How long HomeAce's own saves of a flow count as "HA may still be loading them": HA reloads a saved
 * flow in the background, and until then it still hands out an older config.
 */
export const OWN_SAVE_WINDOW_MS = 30_000;
/** Saves kept per flow within the window; a chain of quick saves rarely has more. */
export const MAX_OWN_SAVES_PER_FLOW = 8;
/** Flows kept at once; the one saved longest ago goes first. */
export const MAX_FLOWS_WITH_OWN_SAVES = 200;

type Chain = {
  /** HA's config right before the first save of the chain. */
  before: string;
  saves: { config: string; at: number }[];
  /**
   * HA has shown one of the saves, so it loaded them: showing `before` again is a change in HA
   * (someone set it back), not HA still loading.
   */
  isLoaded: boolean;
};

/**
 * HomeAce's own recent saves per flow, so the save guard tells "HA still loads what HomeAce just
 * saved" from "someone else changed the flow". A chain is a run of saves each within
 * {@link OWN_SAVE_WINDOW_MS} of the one before; it remembers HA's config before its first save and
 * the saves within the window. Kept in memory only: after a restart HA has long loaded them.
 */
export class OwnSaves {
  private readonly chains = new Map<string, Chain>();

  /** Notes a save HomeAce made: `before` is HA's config when it was saved. */
  record({
    entityId,
    before,
    saved,
    now,
  }: {
    entityId: string;
    before: unknown;
    saved: unknown;
    now: number;
  }): void {
    const chain = this.chainOf(entityId, now) ?? {
      before: fingerprintOf(before),
      saves: [],
      isLoaded: false,
    };
    chain.saves = [...chain.saves, { config: fingerprintOf(saved), at: now }].slice(
      -MAX_OWN_SAVES_PER_FLOW,
    );
    // Newest last, so the oldest goes first when there are too many
    this.chains.delete(entityId);
    this.chains.set(entityId, chain);
    for (const oldest of this.chains.keys()) {
      if (this.chains.size <= MAX_FLOWS_WITH_OWN_SAVES) break;
      this.chains.delete(oldest);
    }
  }

  /**
   * Notes what HA shows for a flow (read for the editor or for a save): once that is one of the
   * chain's saves, HA loaded them, and the config before the chain no longer counts as HA still
   * loading (0.17.0, Session 27).
   */
  noteShown({ entityId, shown, now }: { entityId: string; shown: unknown; now: number }): void {
    const chain = this.chainOf(entityId, now);
    if (!chain || chain.isLoaded) return;

    const config = fingerprintOf(shown);
    chain.isLoaded = chain.saves.some((save) => save.config === config);
  }

  /**
   * Whether HA's config differs from `base` only because HA still loads HomeAce's own saves: the
   * editor starts from HomeAce's last save, and HA shows a config HomeAce saved within the window, or
   * the one right before the chain while HA has shown none of its saves yet.
   */
  isStillLoading({
    entityId,
    base,
    current,
    now,
  }: {
    entityId: string;
    base: unknown;
    current: unknown;
    now: number;
  }): boolean {
    const chain = this.chainOf(entityId, now);
    const last = chain?.saves.at(-1);
    if (!chain || !last || fingerprintOf(base) !== last.config) return false;

    const shown = fingerprintOf(current);
    const isBefore = shown === chain.before && !chain.isLoaded;
    return isBefore || chain.saves.some((save) => save.config === shown);
  }

  /** The chain of this flow with only the saves within the window; none when all are older. */
  private chainOf(entityId: string, now: number): Chain | undefined {
    const chain = this.chains.get(entityId);
    if (!chain) return undefined;

    chain.saves = chain.saves.filter((save) => now - save.at <= OWN_SAVE_WINDOW_MS);
    if (chain.saves.length > 0) return chain;

    this.chains.delete(entityId);
    return undefined;
  }
}
