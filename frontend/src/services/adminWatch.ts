/**
 * What the backend says about "administrators only" inside HA (docs/architecture.md): every answer
 * of the API comes by here (authWatch.ts) and the session check at the start (session.ts); the admin
 * store decides what the page shows.
 */
export type AdminWatchers = {
  /** `ADMIN_ONLY`: the HA user is no administrator. */
  onRefused: () => void;
  /** `ADMIN_CHECK_WAITING`: HA does not say right now who is one. */
  onWaiting: () => void;
  /** Any other answer of HomeAce: the request got through. */
  onAnswer: () => void;
};

/** Message IDs of the guard (backend `messages/`). */
const ADMIN_MESSAGE = { refused: "ADMIN_ONLY", waiting: "ADMIN_CHECK_WAITING" } as const;

let watchers: AdminWatchers | null = null;

/** The admin store listens; null switches it off again (tests). */
export function watchAdmin(next: AdminWatchers | null): void {
  watchers = next;
}

/**
 * @param messageId - The envelope's message; null when the answer did not come from HomeAce (a page
 *   of HA or a proxy in between), which says nothing about the user.
 */
export function reportAdminAnswer(messageId: string | null): void {
  if (messageId === null) return;

  if (messageId === ADMIN_MESSAGE.refused) watchers?.onRefused();
  else if (messageId === ADMIN_MESSAGE.waiting) watchers?.onWaiting();
  else watchers?.onAnswer();
}
