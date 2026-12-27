/**
 * An entry HomeAce takes away itself: deleted (`opens`: what shows in its place, e.g. the switch of a
 * "Schalter als …"), or renamed to a new entity ID (the caller opens the new one).
 */
export type OwnRemoval = { reason: "delete"; opens: string | null } | { reason: "rename" };

/**
 * Entries HomeAce itself takes away (deleting, a new entity ID), until the list shows them gone:
 * their disappearance is no news from HA (`useGoneEntries`). A list answered before the change can
 * still arrive after it, so a mark stays until the entry is seen gone, not only while the request
 * runs. Part of `entriesStore`; `isListed` asks its list.
 */
export function createOwnRemovals(isListed: (entityId: string) => boolean) {
  const removals = new Map<string, OwnRemoval>();

  /**
   * Runs `work` with `entityId` marked as taken away by HomeAce. If the work fails, the mark goes;
   * otherwise it stays until the list shows the entry gone (`takeOwnRemoval`).
   */
  async function removing<T>({
    entityId,
    removal,
    work,
  }: {
    entityId: string;
    removal: OwnRemoval;
    work: () => Promise<T>;
  }): Promise<T> {
    removals.set(entityId, removal);
    try {
      const result = await work();
      // Seen gone already (the mark is used up), or never in the list (a plain entity)
      if (!isListed(entityId)) removals.delete(entityId);
      return result;
    } catch (error) {
      removals.delete(entityId);
      throw error;
    }
  }

  /** Whether HomeAce is taking this entity away right now (a plain entity has no list row to wait for). */
  function isRemoving(entityId: string): boolean {
    return removals.has(entityId);
  }

  /** Why HomeAce took this entry away, if it did; the mark is used up. */
  function takeOwnRemoval(entityId: string): OwnRemoval | null {
    const removal = removals.get(entityId) ?? null;
    removals.delete(entityId);
    return removal;
  }

  return { removing, isRemoving, takeOwnRemoval };
}
