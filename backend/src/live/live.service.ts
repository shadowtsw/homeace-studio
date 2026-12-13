import { Injectable, type OnModuleInit } from "@nestjs/common";
import { debounceTime, groupBy, merge, mergeMap, Observable, share, Subject } from "rxjs";

import { HaConnectionService } from "../ha/ha-connection.service";
import { isRelevantChange, LIVE_EVENT_TYPES, runEntityOf } from "./live-events";

/**
 * Several HA events often come in a burst (e.g. a scene switches many things); the UI should
 * reload once after the burst, not for every single event.
 */
export const LIVE_DEBOUNCE_MS = 500;

/** Tells the UI when something it shows changed in HA. */
@Injectable()
export class LiveService implements OnModuleInit {
  private readonly changes = new Subject<void>();
  /** Events too large to read, dropped unread (HaConnectionService, answer limit). */
  private readonly skips = new Subject<void>();
  /** Automations and scripts whose run started or ended. */
  private readonly runs = new Subject<string>();

  /**
   * Fires at once for every relevant change, and for every skipped event (it may have been one).
   * For caches: a request right after a change must not get the old data while the burst is
   * still going on.
   */
  readonly eachChange$: Observable<void> = merge(this.changes, this.skips);

  /** Fires once after a burst of relevant HA events. Shared by all connected browsers. */
  readonly changes$: Observable<void> = this.changes.pipe(debounceTime(LIVE_DEBOUNCE_MS), share());

  /**
   * Fires once after a burst of skipped events: the UI says it may miss a change, and reloads
   * nothing (an integration that keeps sending too much would otherwise reload it again and again).
   */
  readonly skipped$: Observable<void> = this.skips.pipe(debounceTime(LIVE_DEBOUNCE_MS), share());

  /**
   * The automation or script whose run started or ended, once after a burst per entity. Only the
   * run history of that entry reloads, nothing else: a home with automations running every second
   * must not reload the whole app all the time. One group per entity that ever ran (a handful of
   * small objects per automation).
   */
  readonly runs$: Observable<string> = this.runs.pipe(
    groupBy((entityId) => entityId),
    mergeMap((runsOfOne) => runsOfOne.pipe(debounceTime(LIVE_DEBOUNCE_MS))),
    share(),
  );

  constructor(private readonly ha: HaConnectionService) {}

  /** For changes that do not come from HA, e.g. a new folder plan from an AI. */
  notify(): void {
    this.changes.next();
  }

  onModuleInit(): void {
    for (const eventType of LIVE_EVENT_TYPES) {
      this.ha.subscribe({
        eventType,
        handler: (event) => {
          if (isRelevantChange(event)) this.changes.next();
          const runEntity = runEntityOf(event);
          if (runEntity) this.runs.next(runEntity);
        },
      });
    }
    this.ha.onEventDropped(() => this.skips.next());
  }
}
