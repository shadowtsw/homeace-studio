/**
 * The entity ID of an entry while HomeAce waits for HA. The entry can get another one meanwhile,
 * and its old one can be handed on (Fund 132): what the answer is about lies under `now` by then.
 */
export type HeldId = {
  /** The entity ID the entry has now; null when it is gone, whoever may have its ID. */
  now: () => string | null;
  /** The answer is here: `now` stays as it is from now on. */
  release: () => void;
};

type Held = { entityId: string | null };

const held = new Set<Held>();

/** @example const own = holdId("scene.a"); await save(); own.now(); own.release(); */
export function holdId(entityId: string): HeldId {
  const one: Held = { entityId };
  held.add(one);

  return { now: () => one.entityId, release: () => void held.delete(one) };
}

/** Entries have new entity IDs, all at once: what is held of them follows. */
export function moveHeldIds(moves: readonly { from: string; to: string }[]): void {
  for (const one of held) {
    const move = moves.find(({ from }) => from === one.entityId);
    if (move) one.entityId = move.to;
    else if (moves.some(({ to }) => to === one.entityId)) one.entityId = null;
  }
}

/** The entry is gone: what is held of it is nobody's any more. */
export function dropHeldId(entityId: string): void {
  for (const one of held) if (one.entityId === entityId) one.entityId = null;
}
