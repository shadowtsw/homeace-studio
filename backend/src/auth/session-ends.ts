/** Called once when a session ends. */
export type SessionEndHandler = () => void;

/**
 * Who waits for a session to end: the open live streams of it (Session 260 F2). Logging out, a
 * recheck that finds no admin, the end after 7 days and making room all end a session; a stream that stayed
 * open would otherwise keep sending HA's states.
 */
export class SessionEnds {
  private readonly handlers = new Map<string, Set<SessionEndHandler>>();

  /** @returns Stops waiting, for a stream that closed on its own first. */
  watch({ sessionId, onEnd }: { sessionId: string; onEnd: SessionEndHandler }): () => void {
    let waiting = this.handlers.get(sessionId);
    if (!waiting) {
      waiting = new Set();
      this.handlers.set(sessionId, waiting);
    }
    waiting.add(onEnd);
    const own = waiting;

    return () => {
      own.delete(onEnd);
      if (own.size === 0 && this.handlers.get(sessionId) === own) this.handlers.delete(sessionId);
    };
  }

  /** The session ended: everybody waiting hears it, once. */
  ended(sessionId: string): void {
    const waiting = this.handlers.get(sessionId);
    this.handlers.delete(sessionId);
    for (const onEnd of waiting ?? []) onEnd();
  }

  /** How many sessions have somebody waiting (tests, and nothing piles up). */
  get watchedCount(): number {
    return this.handlers.size;
  }
}
