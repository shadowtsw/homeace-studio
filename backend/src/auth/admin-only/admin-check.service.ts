import { Inject, Injectable, Logger } from "@nestjs/common";

import { logError } from "../../common/utils/log-text";
import { isHaAway } from "../../ha/ha-away";
import { HaConnectionService } from "../../ha/ha-connection.service";
import { HaTimeoutError } from "../../ha/ha-timeout.error";
import { HA_COMMAND } from "../../ha/ha.constants";
import {
  ADMIN_CLOCK,
  ADMIN_ONLY_OPTION,
  ADMIN_TIMING,
  type AdminClock,
} from "./admin-only.constants";
import { adminIdsFrom } from "./admin-ids";

/** `unknown`: HA did not say, so nobody new gets in. */
export type AdminVerdict = "admin" | "notAdmin" | "unknown";

/** HA's last list, kept as the administrators' IDs only. */
type Known = { ids: ReadonlySet<string>; askedAt: number };

/** HA answered, but not with a list of users HomeAce can read. */
class UnexpectedAnswerError extends Error {
  constructor() {
    super("the list of users has an unexpected form");
  }
}

const noAnswerInTime = () => new HaTimeoutError("the list of users");

/**
 * Whether a HA user is an administrator, asked of HA itself (`config/auth/list`).
 *
 * One answer covers every user, so HA is asked at most once a minute however many are there, and
 * nothing is kept per request: only the administrators' IDs of the last answer. While HA does not
 * answer, an administrator stays one for a limited time (`ADMIN_TIMING`); "no administrator" is
 * never said from an old list.
 */
@Injectable()
export class AdminCheckService {
  private readonly logger = new Logger(AdminCheckService.name);
  private known: Known | null = null;
  /** Set while HA is being asked; settles with the answer, or earlier when HA takes too long. */
  private question: Promise<void> | null = null;
  private failedAt: number | null = null;
  /** Troubles logged since HA last answered well: none of them is logged again until it does. */
  private readonly loggedTroubles = new Set<string>();

  constructor(
    private readonly ha: HaConnectionService,
    @Inject(ADMIN_CLOCK) private readonly clock: AdminClock,
  ) {}

  async check(userId: string): Promise<AdminVerdict> {
    if (!this.isKnownFresh() && !this.hasJustFailed()) await this.askOnce();

    if (!this.known) return "unknown";
    const isAdmin = this.known.ids.has(userId);
    if (this.isKnownFresh()) return isAdmin ? "admin" : "notAdmin";

    return isAdmin && this.knownAgeMs() < ADMIN_TIMING.rememberWhileAwayMs ? "admin" : "unknown";
  }

  /** In how many ms the next question to HA is due; 0 when it is overdue. */
  dueInMs(): number {
    return Math.max(ADMIN_TIMING.rememberMs - this.knownAgeMs(), 0);
  }

  private knownAgeMs(): number {
    return this.known ? this.clock.now() - this.known.askedAt : Infinity;
  }

  private isKnownFresh(): boolean {
    return this.knownAgeMs() < ADMIN_TIMING.rememberMs;
  }

  private hasJustFailed(): boolean {
    return this.failedAt !== null && this.clock.now() - this.failedAt < ADMIN_TIMING.askAgainMs;
  }

  /**
   * Requests that come while HA is being asked wait for the same answer, all together no longer than
   * `answerWithinMs`. The question itself stays open, so HA never gets a second one meanwhile, and a
   * late answer still counts.
   */
  private askOnce(): Promise<void> {
    if (this.question) return this.question;

    let timer: NodeJS.Timeout | undefined;
    const tooLong = new Promise<void>((resolve) => {
      timer = setTimeout(() => {
        this.noteTrouble(noAnswerInTime());
        resolve();
      }, ADMIN_TIMING.answerWithinMs);
    });
    const answered = this.ask().finally(() => {
      clearTimeout(timer);
      this.question = null;
    });
    this.question = Promise.race([answered, tooLong]);

    return this.question;
  }

  private async ask(): Promise<void> {
    // Counted from the question, not from the answer: what HA says may be as old as that
    const askedAt = this.clock.now();
    try {
      const answer = adminIdsFrom(await this.ha.call<unknown>({ type: HA_COMMAND.authList }));
      if (!answer) throw new UnexpectedAnswerError();

      this.known = { ids: answer.ids, askedAt };
      this.failedAt = null;
      this.noteAnswer(answer.unreadableCount);
    } catch (error) {
      this.failedAt = this.clock.now();
      // The same trouble as the shorter wait of the requests, so the same line in the log
      this.noteTrouble(error instanceof HaTimeoutError ? noAnswerInTime() : error);
    }
  }

  private noteAnswer(unreadableCount: number): void {
    if (unreadableCount > 0) {
      this.warnOnce(`HomeAce could not read ${unreadableCount} of the users Home Assistant listed`);
      return;
    }
    if (this.loggedTroubles.size === 0) return;
    this.loggedTroubles.clear();
    this.logger.log("Home Assistant answers again who is an administrator");
  }

  private noteTrouble(error: unknown): void {
    const trouble = `Home Assistant did not say who is an administrator: ${logError(error)}.`;
    // HA is there but the answer does not fit: waiting may not help, the switch does
    const wayOut = `If this stays, turn off "${ADMIN_ONLY_OPTION}" in the app's configuration and restart the app`;
    this.warnOnce(isHaAway(error) ? trouble : `${trouble} ${wayOut}`);
  }

  private warnOnce(text: string): void {
    if (this.loggedTroubles.has(text)) return;
    this.loggedTroubles.add(text);
    this.logger.warn(text);
  }
}
