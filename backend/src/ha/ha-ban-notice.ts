import { HttpStatus, Logger } from "@nestjs/common";

import { RareWarning } from "../common/utils/rare-warning";

/** What HA answers an address it has banned (`http/ban.py`), whatever was asked. */
const BANNED_STATUS: number = HttpStatus.FORBIDDEN;
const BANNED_TEXT = "403: Forbidden";
/** A page HA gives everybody: asking for it never counts as a failed login. */
const OPEN_PAGE = "/manifest.json";
const ASK_TIMEOUT_MS = 10_000;

/**
 * HA bans HomeAce's address: every request gets the same bare 403. A refused login or a user without
 * rights is told in JSON, so the two never mix.
 */
export function isBanAnswer({ status, text }: { status: number; text: string }): boolean {
  return status === BANNED_STATUS && text.trim() === BANNED_TEXT;
}

/**
 * Says in the log that HA has banned HomeAce's address, and how to lift that: from outside it looks
 * like "HA is away", and HA never lifts a ban by itself. Shared by the WebSocket, REST and the login.
 * Outside HA only: HA never bans the Supervisor.
 */
export class HaBanNotice {
  private readonly warning: RareWarning;

  /** @param haUrl - HA_URL; null inside HA and in the demo, where nothing is ever said. */
  constructor(
    private readonly haUrl: string | null,
    logger: Pick<Logger, "warn"> = new Logger("HaBan"),
    private readonly now: () => number = () => Date.now(),
  ) {
    this.warning = new RareWarning(logger);
  }

  /** @returns Whether HA's answer is its ban; then the log says so. */
  isBanned(answer: { status: number; text: string }): boolean {
    if (this.haUrl === null || !isBanAnswer(answer)) return false;

    this.warning.warn({
      line:
        "Home Assistant has banned HomeAce's address (403 to every request). Remove the address " +
        'from the file "ip_bans.yaml" in Home Assistant\'s configuration folder and restart Home ' +
        "Assistant",
      now: this.now(),
    });
    return true;
  }

  /** A refused WebSocket names no reason: asks HA for a page that is open to everybody. */
  async look(): Promise<void> {
    if (this.haUrl === null) return;

    try {
      const response = await fetch(`${this.haUrl}${OPEN_PAGE}`, {
        signal: AbortSignal.timeout(ASK_TIMEOUT_MS),
        redirect: "error",
      });
      if (response.status !== BANNED_STATUS) {
        await response.body?.cancel();
        return;
      }
      this.isBanned({ status: response.status, text: await response.text() });
    } catch {
      // HA is away: the caller says that already
    }
  }
}
