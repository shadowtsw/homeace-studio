/**
 * How long HomeAce waits for an answer (decision 28.11.2026, docs/decisions.md "Lade-Anzeigen").
 * After {@link SLOW_REQUEST_MS} it says once that Home Assistant is slow and keeps waiting; after
 * {@link GIVE_UP_REQUEST_MS} it gives up. There is no "Abbrechen": HA may already be doing it.
 */
export const SLOW_REQUEST_MS = 8_000;
export const GIVE_UP_REQUEST_MS = 60_000;

export type RequestWatchers = {
  /** A request has been waiting for {@link SLOW_REQUEST_MS}. */
  onSlow: () => void;
  /** A request got no answer within {@link GIVE_UP_REQUEST_MS}. */
  onGiveUp: () => void;
};

let watchers: RequestWatchers | null = null;

/** The app says how it tells the user (toasts); null switches it off again (tests). */
export function watchRequests(next: RequestWatchers | null): void {
  watchers = next;
}

export function reportSlowRequest(): void {
  watchers?.onSlow();
}

export function reportGivenUpRequest(): void {
  watchers?.onGiveUp();
}
