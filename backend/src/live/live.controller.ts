import { Controller, Sse, type MessageEvent } from "@nestjs/common";
import { defer, finalize, interval, map, merge, type Observable } from "rxjs";

import { LIVE_STREAM_ROUTE } from "./live.constants";
import { LiveService } from "./live.service";

/** Keeps proxies (HA ingress) from closing an idle event stream. */
export const HEARTBEAT_MS = 25_000;

export const LIVE_MESSAGE = {
  changed: "changed",
  /** An event of HA was too large to read and was skipped: the UI may miss a change. */
  skipped: "skipped",
  /** A run of one automation or script started or ended: only its run history reloads. */
  run: "run",
  /** Values of entities changed: the open entity list and details apply them in place. */
  states: "states",
  /** What a group counts as in a blueprint may have changed: open blueprint values read it again. */
  groups: "groups",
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
   * Server-sent events: a default "message" event with `{ "type": "changed", "ids": [...],
   * "isSwitchOnly": false, "seq": n }` after relevant changes in HA (the entities touched, a renamed
   * one with both IDs; null: anything may have changed; `isSwitchOnly`: they were only switched, set
   * or ran, their settings are as before), `{ "type": "skipped", "seq": n }` after an event too large to read,
   * `{ "type": "run", "entityId": "automation.x", "seq": n }` after a run of that automation or script
   * started or ended, `{ "type": "states", "states": [...], "isTrimmed": false, "seq": n }` with the
   * values of entities changed meanwhile (at most every 2 s, only while a stream is open),
   * `{ "type": "groups", "seq": n }` after the members of a group or their device classes may have
   * changed, and a "ping" event as heartbeat. The browser reconnects on its own.
   */
  @Sse(LIVE_STREAM_ROUTE)
  events(): Observable<MessageEvent> {
    // Values are collected only while a browser listens (0.17-Fund 12)
    return defer(() => {
      this.live.listen();
      return this.messages().pipe(finalize(() => this.live.unlisten()));
    });
  }

  private messages(): Observable<MessageEvent> {
    const changes = this.live.changes$.pipe(
      map(({ ids, isSwitchOnly }): MessageEvent => ({
        data: { type: LIVE_MESSAGE.changed, ids, isSwitchOnly, seq: ++this.sequence },
      })),
    );
    const skips = this.live.skipped$.pipe(
      map((): MessageEvent => ({ data: { type: LIVE_MESSAGE.skipped, seq: ++this.sequence } })),
    );
    const runs = this.live.runs$.pipe(
      map((entityId): MessageEvent => ({
        data: { type: LIVE_MESSAGE.run, entityId, seq: ++this.sequence },
      })),
    );
    const states = this.live.states$.pipe(
      map(({ states: values, isTrimmed }): MessageEvent => ({
        data: { type: LIVE_MESSAGE.states, states: values, isTrimmed, seq: ++this.sequence },
      })),
    );
    const groups = this.live.groups$.pipe(
      map((): MessageEvent => ({ data: { type: LIVE_MESSAGE.groups, seq: ++this.sequence } })),
    );
    const heartbeat = interval(HEARTBEAT_MS).pipe(
      map((): MessageEvent => ({ type: LIVE_MESSAGE.ping, data: "" })),
    );

    return merge(changes, skips, runs, states, groups, heartbeat);
  }
}
