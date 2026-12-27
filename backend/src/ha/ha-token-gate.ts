import { Logger } from "@nestjs/common";

import { logText } from "../common/utils/log-text";

/**
 * How long HomeAce leaves HA alone after HA refused HA_TOKEN. HA counts every refused token against
 * HomeAce's address and, with `ip_ban_enabled`, bans it; a reconnect every few seconds would get
 * there within minutes. Waiting does not hide anything: the log says why and how to try at once.
 */
export const HA_TOKEN_RETRY_MS = 5 * 60_000;

/** HA refused HA_TOKEN a short while ago; nothing is sent to HA until the wait is over. */
export class HaTokenRejectedError extends Error {
  constructor(readonly retryInMs: number) {
    super(
      `Home Assistant refused HA_TOKEN; HomeAce tries again in ${Math.ceil(retryInMs / 1000)} s`,
    );
    this.name = "HaTokenRejectedError";
  }
}

/**
 * The error of a WebSocket login HA refused, with HA's words. Every log line takes it through
 * `logError` (quoted and masked once, Session 260 F7 and Session 258 L3; the log guard
 * `log-guard.spec.ts` turns a raw error text in a log line red), and no answer of the app shows it.
 */
export function tokenRefusedError(said: string | undefined): Error {
  return new Error(`Home Assistant rejected the token: ${said ?? "(none)"}`);
}

/**
 * Shared by the WebSocket and the REST side, so a refused token stops both. Only outside HA: inside
 * HA the Supervisor's token is never wrong for long, and the app stays exactly as it is.
 */
export class HaTokenGate {
  private closedUntil = 0;

  constructor(
    private readonly isActive: boolean,
    private readonly logger = new Logger("HaToken"),
    private readonly now: () => number = () => Date.now(),
  ) {}

  /** Milliseconds until HA may be asked again; 0 when it may be asked now. */
  waitMs(): number {
    return Math.max(0, this.closedUntil - this.now());
  }

  /** @throws HaTokenRejectedError while the wait after a refused token is not over. */
  assertOpen(): void {
    const waitMs = this.waitMs();
    if (waitMs > 0) throw new HaTokenRejectedError(waitMs);
  }

  /**
   * HA refused the token: closes the gate for HA_TOKEN_RETRY_MS and says so in the log.
   *
   * @param detail - What HA said or did; quoted in the log, it may come from HA's answer.
   */
  refused(detail: string): void {
    if (!this.isActive) return;

    this.closedUntil = this.now() + HA_TOKEN_RETRY_MS;
    this.logger.error(
      `Home Assistant refused HA_TOKEN (${logText(detail)}). HomeAce tries again in ` +
        `${HA_TOKEN_RETRY_MS / 60_000} minutes, so HA does not ban its address. ` +
        "Check the token (HA profile → Security → Long-lived access tokens) and restart HomeAce " +
        "to try at once.",
    );
  }
}
