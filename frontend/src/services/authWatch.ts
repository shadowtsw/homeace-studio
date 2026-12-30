import { reportAdminAnswer } from "./adminWatch";
import { AUTH_MESSAGE } from "./session";
import { currentSessionKey } from "./sessionKey";

/**
 * What the session guard says about requests in the container (docs/features/docker-login.md):
 * the login ended, HA cannot confirm it right now, HA refused HomeAce's own token, or a request got
 * through again. apiFetch and the live stream report here; the auth store decides what the page shows.
 */
export type AuthWatchers = {
  /** `AUTH_REQUIRED`: no valid session (any more). */
  onLoggedOut: () => void;
  /** `AUTH_HA_UNREACHABLE`: HA cannot confirm the session right now; it stays. */
  onWaiting: () => void;
  /** `HA_TOKEN_REFUSED`: HA refused `HA_TOKEN`; nothing changes until HomeAce restarts. */
  onTokenRefused: () => void;
  /** A request got an ordinary answer. */
  onAnswer: () => void;
};

let watchers: AuthWatchers | null = null;

/** The auth store listens; null switches it off again (tests). */
export function watchAuth(next: AuthWatchers | null): void {
  watchers = next;
}

/**
 * Called with every answer the backend gave; other refusals stay with the caller. An answer to a
 * request with an older key (`sentKey`) says nothing about the login this page works with now: a
 * new login may have come in while it was under way.
 */
export function reportAnswer({
  ok,
  messageId,
  sentKey,
}: {
  ok: boolean;
  messageId: string | null;
  sentKey: string | null;
}): void {
  reportAdminAnswer(messageId);
  if (sentKey !== currentSessionKey()) return;

  if (ok) watchers?.onAnswer();
  else if (messageId === AUTH_MESSAGE.required) watchers?.onLoggedOut();
  else if (messageId === AUTH_MESSAGE.haUnreachable) watchers?.onWaiting();
  else if (messageId === AUTH_MESSAGE.haTokenRefused) watchers?.onTokenRefused();
}
