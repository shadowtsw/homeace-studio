import { AUTH_TIMING } from "./auth.constants";
import { createSecret } from "./login-states";

type PendingCode = { sessionId: string; expiresAt: number };

/**
 * One-time codes on the way home after a login (owner 27.12.2026): the callback puts one on
 * HomeAce's address, and the page exchanges it, together with its session cookie, for the key half.
 * The cookie alone gets the key nowhere: another service on the same host receives that cookie too
 * (browsers do not keep cookies apart by port), but it never sees the address.
 */
export class LoginCodes {
  private readonly pending = new Map<string, PendingCode>();

  create({ sessionId, now }: { sessionId: string; now: number }): string {
    this.dropExpired(now);
    const code = createSecret();
    this.pending.set(code, { sessionId, expiresAt: now + AUTH_TIMING.loginCodeTtlMs });

    return code;
  }

  /**
   * Uses up a code: true only once, in time and with the cookie of its own session. A wrong cookie
   * uses it up as well, so nobody can try cookies against one code.
   */
  consume({ code, sessionId, now }: { code: string; sessionId: string; now: number }): boolean {
    const found = this.pending.get(code);
    if (!found) return false;

    this.pending.delete(code);

    return now < found.expiresAt && found.sessionId === sessionId;
  }

  private dropExpired(now: number): void {
    for (const [code, { expiresAt }] of this.pending) {
      if (now >= expiresAt) this.pending.delete(code);
    }
  }
}
