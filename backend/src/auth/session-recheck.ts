import type { Logger } from "@nestjs/common";

import { logError } from "../common/utils/log-text";
import { shortId } from "../common/utils/short-id";
import type { HaLoginRepository } from "./repositories/login.repository";
import type { AuthSession } from "./session-store";

type SessionRecheckOptions = {
  ha: HaLoginRepository;
  logger: Pick<Logger, "warn">;
  /** Ends a session here and at HA. */
  end: (session: AuthSession) => Promise<void>;
};

/** Asks HA whether the user of a session is still active and an admin; ends the session when not. */
export class SessionRecheck {
  private readonly ha: HaLoginRepository;
  private readonly logger: Pick<Logger, "warn">;
  private readonly end: (session: AuthSession) => Promise<void>;
  /** Running rechecks by session ID: parallel requests wait for the same one. */
  private readonly running = new Map<string, Promise<boolean>>();

  constructor({ ha, logger, end }: SessionRecheckOptions) {
    this.ha = ha;
    this.logger = logger;
    this.end = end;
  }

  /** @throws HaLoginUnreachableError or HaTokenRejectedError when HA cannot be asked. */
  isStillAdmin(session: AuthSession): Promise<boolean> {
    let running = this.running.get(session.id);
    if (!running) {
      running = this.ask(session).finally(() => this.running.delete(session.id));
      this.running.set(session.id, running);
    }

    return running;
  }

  private async ask(session: AuthSession): Promise<boolean> {
    const accessToken = await this.ha.refreshAccess(session.refreshToken);
    const user = accessToken ? await this.ha.currentUser(accessToken) : null;
    const isStillAdmin = user !== null && user.isAdmin && user.id === session.userId;
    if (isStillAdmin) return true;

    this.logger.warn(`Session ended: user ${shortId(session.userId)} is no active admin any more`);
    await this.end(session);
    if (user === null) await this.clearFailedLoginsQuietly();

    return false;
  }

  /** HA counted its refusal as a failed login: several sessions ending so must not add up to a ban. */
  private async clearFailedLoginsQuietly(): Promise<void> {
    try {
      await this.ha.clearFailedLogins();
    } catch (error) {
      this.logger.warn(`Could not log in to clear failed logins: ${logError(error)}`);
    }
  }
}
