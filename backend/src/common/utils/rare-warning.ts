import type { Logger } from "@nestjs/common";

export const RARE_WARNING_EVERY_MS = 60 * 60_000;

/**
 * A warning about something refused that anybody can cause as often as they like: the log names it,
 * but at most once an hour, so nobody fills the log.
 */
export class RareWarning {
  private lastAt: number | null = null;

  constructor(private readonly logger: Pick<Logger, "warn">) {}

  /** @param now - The time in milliseconds, from the caller's clock. */
  warn({ line, now }: { line: string; now: number }): void {
    // Only counted forward: a clock set back must not keep it quiet for weeks
    const isRecent =
      this.lastAt !== null && now >= this.lastAt && now - this.lastAt < RARE_WARNING_EVERY_MS;
    if (isRecent) return;

    this.lastAt = now;
    this.logger.warn(`${line} (logged at most once an hour)`);
  }
}
