import { Injectable, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import {
  debounceTime,
  defer,
  groupBy,
  map,
  merge,
  mergeMap,
  Observable,
  share,
  Subject,
  tap,
} from "rxjs";

import { HaConnectionService } from "../ha/ha-connection.service";
import { HaTokenGate } from "../ha/ha-token-gate";
import { ANY_CHANGE, liveChangeOf, mergeChanges, type LiveChange } from "./live-changes";
import {
  changesGroupClasses,
  isRelevantChange,
  LIVE_EVENT_TYPES,
  liveStateOf,
  mergeLiveStates,
  runEntityOf,
  type LiveState,
} from "./live-events";

/**
 * Several HA events often come in a burst (e.g. a scene switches many things); the UI should
 * reload once after the burst, not for every single event.
 */
export const LIVE_DEBOUNCE_MS = 500;

/**
 * Values of entities go out at most this often, as one batch (0.17-Fund 12): a sensor that reports
 * every second costs each browser one small message per 2 s, never a reload of the entity list.
 */
export const LIVE_STATES_MS = 2_000;
/**
 * At most this many entities per batch, the ones changed last; more set `isTrimmed` and the open
 * view reloads the rest now and then (energy sensors of a big home can stay above it for good).
 */
export const LIVE_STATES_MAX = 300;

/** One batch of the live signal "states". */
export type LiveStates = { states: LiveState[]; isTrimmed: boolean };

/** Tells the UI when something it shows changed in HA. */
@Injectable()
export class LiveService implements OnModuleInit, OnModuleDestroy {
  private readonly changes = new Subject<LiveChange>();
  /** Events too large to read, dropped unread (HaConnectionService, answer limit). */
  private readonly skips = new Subject<void>();
  /** Automations and scripts whose run started or ended. */
  private readonly runs = new Subject<string>();
  private readonly states = new Subject<LiveStates>();
  /** Events that can change what a group counts as in a blueprint (`changesGroupClasses`). */
  private readonly groupChanges = new Subject<void>();
  /**
   * The newest value per entity since the last batch, in the order they changed last (a changed
   * one moves to the end). Held only while a browser listens; at most one entry per entity.
   */
  private readonly pendingStates = new Map<string, LiveState>();
  /** Open event streams (browsers); values are collected and sent only while there is one. */
  private listeners = 0;
  private statesTimer: ReturnType<typeof setInterval> | null = null;

  /**
   * Fires at once for every relevant change, and for every skipped event (it may have been one).
   * For caches: a request right after a change must not get the old data while the burst is
   * still going on.
   */
  readonly eachChange$: Observable<unknown> = merge(this.changes, this.skips);

  /**
   * Fires once after a burst of relevant HA events, with the entities they touched and whether they
   * were only switched. Shared by all connected browsers; collected only while there is one.
   */
  readonly changes$: Observable<LiveChange> = defer(() => {
    let burst: LiveChange | null = null;
    return this.changes.pipe(
      tap((change) => (burst = burst ? mergeChanges(burst, change) : change)),
      debounceTime(LIVE_DEBOUNCE_MS),
      map(() => {
        const whole = burst ?? ANY_CHANGE;
        burst = null;
        return whole;
      }),
    );
  }).pipe(share());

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

  /**
   * Fires once after a burst of events that can change what a group counts as in a blueprint (its
   * members, their device classes). Its own narrow signal, like a run: such an event is often no
   * relevant change (a group of sensors is no shown domain), and only a browser with blueprint
   * values open reads the entity list again for it.
   */
  readonly groups$: Observable<void> = this.groupChanges.pipe(
    debounceTime(LIVE_DEBOUNCE_MS),
    share(),
  );

  /** Batches of entity values, at most one per {@link LIVE_STATES_MS}, none without a change. */
  readonly states$: Observable<LiveStates> = this.states.asObservable();

  constructor(
    private readonly ha: HaConnectionService,
    // The type is written out, Nest finds the shared gate by it
    private readonly tokenGate: HaTokenGate = new HaTokenGate(false),
  ) {}

  /** A browser opened the event stream: values are collected and batched from now on. */
  listen(): void {
    this.listeners += 1;
    if (this.statesTimer) return;
    this.statesTimer = setInterval(() => this.sendStates(), LIVE_STATES_MS);
  }

  /** A browser closed the event stream; with none left nothing is collected or sent. */
  unlisten(): void {
    this.listeners = Math.max(0, this.listeners - 1);
    if (this.listeners > 0) return;
    this.stopStates();
  }

  onModuleDestroy(): void {
    this.stopStates();
  }

  private stopStates(): void {
    if (this.statesTimer) clearInterval(this.statesTimer);
    this.statesTimer = null;
    this.pendingStates.clear();
  }

  private collectState(state: LiveState): void {
    if (this.listeners === 0) return;
    // An event entity keeps the events of the batch, not only the last one (Fund 18)
    const merged = mergeLiveStates(this.pendingStates.get(state.entityId), state);
    this.pendingStates.delete(state.entityId);
    this.pendingStates.set(state.entityId, merged);
  }

  /** Sends what changed since the last batch, the last {@link LIVE_STATES_MAX} of it; nothing if nothing did. */
  private sendStates(): void {
    if (this.pendingStates.size === 0) return;
    const all = [...this.pendingStates.values()];
    this.pendingStates.clear();
    this.states.next({
      states: all.slice(-LIVE_STATES_MAX),
      isTrimmed: all.length > LIVE_STATES_MAX,
    });
  }

  /** For changes that do not come from HA, e.g. a new folder plan from an AI. */
  notify(): void {
    this.changes.next(ANY_CHANGE);
  }

  onModuleInit(): void {
    for (const eventType of LIVE_EVENT_TYPES) {
      this.ha.subscribe({
        eventType,
        handler: (event) => {
          if (isRelevantChange(event)) this.changes.next(liveChangeOf(event));
          const runEntity = runEntityOf(event);
          if (runEntity) this.runs.next(runEntity);
          if (changesGroupClasses(event)) this.groupChanges.next();
          const state = liveStateOf(event);
          if (state) this.collectState(state);
        },
      });
    }
    // What happened while the connection was down was never heard: a home that came back without a
    // change of its own would go on showing what is no longer there
    this.ha.onRestored(() => this.changes.next(ANY_CHANGE));
    // No event comes any more: an open page nobody clicks in would go on saying "Live". It
    // reads again and hears why
    this.tokenGate.onRefused(() => this.changes.next(ANY_CHANGE));
    this.ha.onEventDropped(() => this.skips.next());
  }
}
