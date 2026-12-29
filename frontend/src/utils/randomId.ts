/**
 * A name nobody else has, to tell things of this page apart; no secret. Not crypto.randomUUID:
 * behind plain-http ingress it does not exist.
 */
export function randomId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
