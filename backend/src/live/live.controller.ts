import { Controller, Sse, type MessageEvent } from "@nestjs/common";
import { interval, map, merge, type Observable } from "rxjs";

import { LiveService } from "./live.service";

/** Keeps proxies (HA ingress) from closing an idle event stream. */
export const HEARTBEAT_MS = 25_000;

export const LIVE_MESSAGE = {
  changed: "changed",
  /** An event of HA was too large to read and was skipped: the UI may miss a change. */
  skipped: "skipped",
  /** A run of one automation or script started or ended: only its run history reloads. */
  run: "run",
  ping: "ping",
} as const;

@Controller()
export class LiveController {
  /**
   * Numbers every message: the browser keeps only the latest text, and an identical text would not
   * count as a change (live updates then stopped after the first one).
   */
  private sequence = 0;

  constructor(private readonly live: LiveService) {}

  /**
   * Server-sent events: a default "message" event with `{ "type": "changed", "seq": n }` after relevant
   * changes in HA, `{ "type": "skipped", "seq": n }` after an event too large to read,
   * `{ "type": "run", "entityId": "automation.x", "seq": n }` after a run of that automation or script
   * started or ended, and a "ping" event as heartbeat. The browser reconnects on its own.
   */
  @Sse("events")
  events(): Observable<MessageEvent> {
    const changes = this.live.changes$.pipe(
      map((): MessageEvent => ({ data: { type: LIVE_MESSAGE.changed, seq: ++this.sequence } })),
    );
    const skips = this.live.skipped$.pipe(
      map((): MessageEvent => ({ data: { type: LIVE_MESSAGE.skipped, seq: ++this.sequence } })),
    );
    const runs = this.live.runs$.pipe(
      map((entityId): MessageEvent => ({
        data: { type: LIVE_MESSAGE.run, entityId, seq: ++this.sequence },
      })),
    );
    const heartbeat = interval(HEARTBEAT_MS).pipe(
      map((): MessageEvent => ({ type: LIVE_MESSAGE.ping, data: "" })),
    );

    return merge(changes, skips, runs, heartbeat);
  }
}
