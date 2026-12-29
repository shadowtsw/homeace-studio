import type { HaState } from "../../ha/ha.types";
import type { SceneValue } from "../scene.model";
import { dropOldest } from "./drop-oldest";
import { showsSent } from "./same-scene-value";

/** So long a device may take to report what it was told (slow lamps, transitions). */
export const REPORT_MS = 10_000;
/** So long a cover, a lock or an alarm may be on its way. */
export const MOVE_MS = 120_000;
/** After that a trial may be a forgotten one, and its device changed on purpose since. */
export const RECENT_MS = 600_000;
/** Ten full scenes at once; the device untouched longest goes first and then stays as it is. */
export const MAX_DEVICE_RECORDS = 2_000;
/** Live edits come up to four times a second. */
const MAX_OWN_CALLS = 5_000;

const NO_STATE = new Set(["unavailable", "unknown"]);
const MOVING = new Set([
  "opening",
  "closing",
  "locking",
  "unlocking",
  "arming",
  "disarming",
  "pending",
  "returning",
]);

type DeviceRecord = {
  /** How the device was before all the trials that touched it. */
  before: SceneValue;
  /** What a trial sent last, also from a live edit; kept a little after the way back. */
  sent: SceneValue;
  /** When something was last sent to it, there or back. */
  sentAt: number;
  /** Who sent last and so puts it back; null once it is back. */
  lastTrial: string | null;
  /** The trials that show it. */
  trials: Set<string>;
  /** HA answered every call for it, so each one is known by its name ({@link DeviceRecords.answered}). */
  isTraceable: boolean;
};

/**
 * What the trials of all scenes did to each device. Per device and not per scene: a lamp two scenes
 * share, or one whose tab crashed, still knows how it was before the first of them.
 */
export class DeviceRecords {
  private readonly records = new Map<string, DeviceRecord>();
  /** The context IDs of our own calls: a state with another user's call was set by a person. */
  private readonly ownCalls = new Set<string>();

  get size(): number {
    return this.records.size;
  }

  isHeldBy({ deviceId, trialId }: { deviceId: string; trialId: string }): boolean {
    return this.records.get(deviceId)?.trials.has(trialId) ?? false;
  }

  heldBy(trialId: string): string[] {
    return [...this.records].filter(([, { trials }]) => trials.has(trialId)).map(([id]) => id);
  }

  /**
   * A trial touches the device for the first time. Still at what the last trial sent or on its way:
   * it keeps the older "before". Anything else is how somebody wants it now, also the same value when
   * the device was switched away and back since, and always what a person set in HA.
   * Without any state worth going back to (unavailable) the older "before" counts only while a trial
   * still holds the device. Once it is back somebody may have locked the door since, unseen: nothing
   * is kept then, and the device stays as it will be.
   */
  begin(options: {
    deviceId: string;
    trialId: string;
    state: HaState | undefined;
    now: number;
  }): void {
    const { deviceId, trialId, state, now } = options;
    const current = state && !NO_STATE.has(state.state) ? valueOf(state) : null;
    const known = this.records.get(deviceId);

    const isHeld = (known?.trials.size ?? 0) > 0;
    const isStillFromTrial =
      known && (current ? this.isStillFromTrial({ deviceId, record: known, state, now }) : isHeld);

    if (isStillFromTrial) {
      known.trials.add(trialId);
      return;
    }

    this.records.delete(deviceId);
    if (!current) return;

    this.records.set(deviceId, {
      before: current,
      sent: current,
      sentAt: now,
      lastTrial: null,
      trials: new Set([...(known?.trials ?? []), trialId]),
      isTraceable: true,
    });
  }

  /** Marked before HA is asked: a call that fails may have switched some devices all the same. */
  sent(options: { deviceId: string; trialId: string; value: SceneValue; now: number }): void {
    const { deviceId, trialId, value, now } = options;
    const record = this.records.get(deviceId);
    if (!record) return;

    // Set anew: the map keeps the order of the last use, for the limit
    this.records.delete(deviceId);
    this.records.set(deviceId, { ...record, sent: value, sentAt: now, lastTrial: trialId });
  }

  /** HA answered a call for these devices with its context ID, or did not (null). */
  answered({ deviceIds, contextId }: { deviceIds: readonly string[]; contextId: string | null }) {
    if (contextId !== null) {
      this.ownCalls.add(contextId);
      dropOldest(this.ownCalls, MAX_OWN_CALLS);
      return;
    }

    for (const id of deviceIds) {
      const record = this.records.get(id);
      if (record) record.isTraceable = false;
    }
  }

  /** How the devices go back: only those this trial sent last; another one still shows the rest. */
  waysBack({
    deviceIds,
    trialId,
  }: {
    deviceIds: readonly string[];
    trialId: string;
  }): Record<string, SceneValue> {
    return Object.fromEntries(
      deviceIds.flatMap((id) => {
        const record = this.records.get(id);
        return record?.lastTrial === trialId ? [[id, record.before]] : [];
      }),
    );
  }

  /**
   * The device is back, for every trial that showed it. The record stays while the device may still
   * be on its way, else a trial right after would take the tried value for "before".
   */
  isBack({ deviceId, now }: { deviceId: string; now: number }): void {
    const record = this.records.get(deviceId);
    if (!record) return;

    record.lastTrial = null;
    record.sentAt = now;
    record.trials.clear();
  }

  sentLongAgo({ deviceIds, now }: { deviceIds: readonly string[]; now: number }): string[] {
    return deviceIds.filter((id) => now - (this.records.get(id)?.sentAt ?? now) > RECENT_MS);
  }

  /** Which of the devices somebody changed after a trial sent to them last. */
  changedSince({
    deviceIds,
    states,
  }: {
    deviceIds: readonly string[];
    states: readonly HaState[];
  }): string[] {
    const stateOf = new Map(states.map((state) => [state.entity_id, state]));

    return deviceIds.filter((entityId) => {
      const state = stateOf.get(entityId);
      const record = this.records.get(entityId);
      if (!record || !state) return false;

      const { sent } = record;
      return (
        this.isByPerson({ record, state }) ||
        wasSwitchedSince({ record, state }) ||
        !showsSent({ entityId, current: valueOf(state), sent })
      );
    });
  }

  /** The trial no longer shows the device; without anybody left nothing is kept. */
  release({ deviceId, trialId }: { deviceId: string; trialId: string }): void {
    const record = this.records.get(deviceId);
    if (!record?.trials.delete(trialId)) return;

    if (record.trials.size === 0) this.records.delete(deviceId);
  }

  /** Lets go what is back and settled, and the longest untouched above the limit. */
  tidyUp(now: number): string[] {
    for (const [id, { lastTrial, trials, sentAt }] of this.records) {
      if (lastTrial === null && trials.size === 0 && now - sentAt > MOVE_MS)
        this.records.delete(id);
    }

    const tooMany = [...this.records.keys()].slice(0, Math.max(0, this.size - MAX_DEVICE_RECORDS));
    for (const id of tooMany) this.records.delete(id);
    return tooMany;
  }

  private isStillFromTrial({
    deviceId,
    record,
    state,
    now,
  }: {
    deviceId: string;
    record: DeviceRecord;
    state: HaState | undefined;
    now: number;
  }): boolean {
    if (!state) return true;
    if (this.isByPerson({ record, state })) return false;
    const age = now - record.sentAt;
    const isOnItsWay = age <= REPORT_MS || (age <= MOVE_MS && MOVING.has(state.state));
    if (isOnItsWay) return true;
    if (record.lastTrial === null || wasSwitchedSince({ record, state })) return false;

    return showsSent({ entityId: deviceId, current: valueOf(state), sent: record.sent });
  }

  /**
   * A person set it in HA (or somebody ran something from here): the state names a call with a user
   * that is none of ours. A switch on the wall, an automation or a late report names no user.
   */
  private isByPerson({ record, state }: { record: DeviceRecord; state: HaState }): boolean {
    const { context } = state;
    if (!record.isTraceable || !context?.user_id) return false;

    return !this.ownCalls.has(context.id);
  }
}

/**
 * Switched off and on again, it may show the tried value once more, but now somebody wants it so.
 * HA's time and ours may differ a little, and a slow device arrives late: hence the room.
 */
function wasSwitchedSince({ record, state }: { record: DeviceRecord; state: HaState }): boolean {
  return Date.parse(state.last_changed ?? "") - record.sentAt > MOVE_MS;
}

/** A device's state as scene values: with all its attributes, as HA would photograph it. */
export function valueOf(state: HaState): SceneValue {
  return { state: state.state, ...(state.attributes as Record<string, unknown>) };
}
