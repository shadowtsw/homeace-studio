import { Logger } from "@nestjs/common";

import { logText } from "../common/utils/log-text";

/** HA refused HA_TOKEN; nothing more is sent to HA with it until HomeAce restarts. */
export class HaTokenRejectedError extends Error {
  constructor() {
    super("Home Assistant refused HA_TOKEN; HomeAce asks again only after a restart");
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
 * Closes for good once HA refused HA_TOKEN: HA counts every refused token against HomeAce's address,
 * never forgets that by itself and may ban the address. Waiting hardly ever makes a refused token
 * right: HA has loaded its users before it answers anybody, also while it starts. Only a clock of HA
 * behind the day the token was made would; then HomeAce needs a restart, too.
 *
 * Shared by the WebSocket, the REST side and the login, so a refused token stops them all. Only
 * outside HA: inside HA the Supervisor's token is never wrong for long, and the app stays as it is.
 */
export class HaTokenGate {
  private isRefused = false;
  /** HA took the token on REST once; WebSocket and REST differ, REST also needs an admin. */
  private isTaken = false;
  /** The requests before this one, until HA took the token. */
  private queue: Promise<unknown> = Promise.resolve();
  private readonly refusedHandlers: (() => void)[] = [];

  constructor(
    private readonly isActive: boolean,
    private readonly logger = new Logger("HaToken"),
  ) {}

  get isClosed(): boolean {
    return this.isRefused;
  }

  /** @throws HaTokenRejectedError once HA has refused the token. */
  assertOpen(): void {
    if (this.isRefused) throw new HaTokenRejectedError();
  }

  /**
   * Runs a request with the token. Until HA took it once they go one after the other: several at
   * the same time would each count as a failed login.
   *
   * @throws HaTokenRejectedError once HA has refused the token.
   */
  async ask<T>(request: () => Promise<T>): Promise<T> {
    this.assertOpen();
    if (!this.isActive || this.isTaken) return request();

    const answer = this.queue.then(() => {
      this.assertOpen();
      return request();
    });
    this.queue = answer.catch(() => undefined);

    return answer;
  }

  /** HA answered a request with the token. */
  taken(): void {
    this.isTaken = true;
  }

  /** Calls `handler` once, when HA refuses the token. */
  onRefused(handler: () => void): void {
    this.refusedHandlers.push(handler);
  }

  /**
   * HA refused the token: closes the gate and says so in the log, once.
   *
   * @param detail - What HA said or did; quoted in the log, it may come from HA's answer.
   */
  refused(detail: string): void {
    if (!this.isActive || this.isRefused) return;

    this.isRefused = true;
    this.logger.error(
      `Home Assistant refused HA_TOKEN (${logText(detail)}). HomeAce asks Home Assistant nothing ` +
        "more with it, so HA does not ban its address. Check the token (HA profile → Security → " +
        "Long-lived access tokens), then restart HomeAce.",
    );
    this.refusedHandlers.forEach((handler) => handler());
  }
}
