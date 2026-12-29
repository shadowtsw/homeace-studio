import type { Logger } from "@nestjs/common";

import { RareWarning } from "../common/utils/rare-warning";
import { AUTH_LIMITS, AUTH_TIMING, LOGIN_PROBLEM } from "./auth.constants";
import type { AuthClock } from "./auth.service";
import { RefusedCodes } from "./refused-codes";
import {
  HaLoginUnreachableError,
  type HaLoginRepository,
  type HaTokens,
} from "./repositories/login.repository";

const MINUTE_MS = 60_000;

type CodeExchangeOptions = {
  ha: HaLoginRepository;
  clock: AuthClock;
  logger: Pick<Logger, "warn">;
};

/**
 * Hands login codes to HA so that refused ones never get HomeAce banned there. HA counts each as a
 * failed login of HomeAce's address and forgets them at the next login that works, so:
 * - one code at a time, and after a refused one HomeAce logs in once with HA_TOKEN;
 * - only a few refused ones in a while. That login also clears what HA counted for others behind the
 *   same address (a proxy, a NAT), and must not come more often than an open page causes it anyway.
 */
export class CodeExchange {
  private readonly ha: HaLoginRepository;
  private readonly clock: AuthClock;
  private readonly refused = new RefusedCodes();
  private readonly refusedWarning: RareWarning;
  private readonly spentWarning: RareWarning;
  /** The codes before this one. */
  private queue: Promise<unknown> = Promise.resolve();
  /** HA may have counted a refused code that no login has cleared yet. */
  private isClearDue = false;

  constructor({ ha, clock, logger }: CodeExchangeOptions) {
    this.ha = ha;
    this.clock = clock;
    this.refusedWarning = new RareWarning(logger);
    this.spentWarning = new RareWarning(logger);
  }

  /** Too many refused codes: no login can end well now, so none should start. Says so in the log. */
  isClosed(): boolean {
    const now = this.clock.now();
    if (!this.refused.isSpent(now)) return false;

    this.spentWarning.warn({
      line:
        `No new logins for up to ${AUTH_TIMING.refusedCodeMs / MINUTE_MS} minutes: Home Assistant ` +
        `refused ${AUTH_LIMITS.refusedCodes} login codes, and more could get HomeAce's address ` +
        "banned there. Who is logged in works on",
      now,
    });
    return true;
  }

  /**
   * @returns HA's tokens, or why there are none.
   * @throws HaLoginUnreachableError when HA cannot be asked.
   */
  exchange(
    code: string,
  ): Promise<HaTokens | typeof LOGIN_PROBLEM.failed | typeof LOGIN_PROBLEM.busy> {
    const answer = this.queue.then(() => this.exchangeNext(code));
    this.queue = answer.catch(() => undefined);

    return answer;
  }

  private async exchangeNext(
    code: string,
  ): Promise<HaTokens | typeof LOGIN_PROBLEM.failed | typeof LOGIN_PROBLEM.busy> {
    if (this.isClosed()) return LOGIN_PROBLEM.busy;
    if (this.isClearDue) await this.clear();

    // Until HA's answer is here: one that got lost on the way may have been a refusal
    this.isClearDue = true;
    const tokens = await this.ha.exchangeCode(code);
    if (tokens) {
      this.isClearDue = false;
      return tokens;
    }

    const now = this.clock.now();
    this.refused.note(now);
    this.refusedWarning.warn({
      line: "Home Assistant refused a login code: too late, used already, or made up",
      now,
    });
    await this.clear().catch((error: unknown) => {
      // Due before the next code then
      if (!(error instanceof HaLoginUnreachableError)) throw error;
    });

    return LOGIN_PROBLEM.failed;
  }

  private async clear(): Promise<void> {
    await this.ha.clearFailedLogins();
    this.isClearDue = false;
  }
}
