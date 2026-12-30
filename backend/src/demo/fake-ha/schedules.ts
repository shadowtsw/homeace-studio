// The schedule helper in the demo: HA's checks of `schedule/create · update` and the entity's state
// (on while a block runs, `next_event`, the running block's extras as attributes).

import { blocksOfWeek, nextStartAfter, runningAt } from "../../core/schedules/scheduleBlocks";
import { keptOf, readScheduleWeek } from "../../core/schedules/scheduleCheck";
import {
  SECONDS_PER_DAY,
  SECONDS_PER_HOUR,
  SECONDS_PER_MINUTE,
  SECONDS_PER_WEEK,
  WEEKDAYS,
} from "../../core/schedules/scheduleFormat";
import { HaCommandError } from "../../ha/ha-command.error";
import { emit, type FakeHaData } from "./data";
import type { Payload } from "./shared";

export const SCHEDULE_TYPE = "schedule";
export const GET_SCHEDULE = "get_schedule";
const DAYS_PER_WEEK = 7;
const MS_PER_SECOND = 1000;
/** HA's error code for a body its schema refuses. */
const INVALID_FORMAT = "invalid_format";
/** Attributes HA sets itself; everything else on a schedule's state is a running block's extras. */
const OWN_ATTRIBUTES = ["friendly_name", "icon"];

/**
 * Like HA: refuses From after To and overlapping blocks, writes times as HH:MM:SS and sorts each
 * day (HA 2026.12). Names of extras are not checked: HA takes any text there.
 *
 * @returns The stored item without its id.
 */
export function checkedScheduleItem(payload: Payload): Payload {
  const week = Object.fromEntries(WEEKDAYS.map((day) => [day, payload[day] ?? []]));
  const read = readScheduleWeek(week, keptOf(week));

  if (read.problem) {
    throw new HaCommandError(INVALID_FORMAT, `Invalid schedule: ${read.problem.code}`);
  }

  const item: Payload = { name: payload.name };
  if (typeof payload.icon === "string") item.icon = payload.icon;

  return { ...item, ...read.week };
}

/** Seconds since Monday 00:00 of this week, in the demo server's time. */
function secondOfWeek(now: Date): number {
  const day = (now.getDay() + DAYS_PER_WEEK - 1) % DAYS_PER_WEEK;

  return (
    day * SECONDS_PER_DAY +
    now.getHours() * SECONDS_PER_HOUR +
    now.getMinutes() * SECONDS_PER_MINUTE +
    now.getSeconds()
  );
}

/** On or off now, the next change, and the running block's extras. */
export function scheduleStateOf(
  item: Payload,
  now = new Date(),
): { state: string; attributes: Payload } {
  const blocks = blocksOfWeek(item);
  const second = secondOfWeek(now);
  const at = (target: number): string =>
    new Date(now.getTime() + (target - second) * MS_PER_SECOND).toISOString();
  const running = runningAt(blocks, second);

  if (running) {
    // Like HA, which stores a block over midnight as two: the next change is midnight at the latest
    const end = running.start <= second ? running.end : running.end - SECONDS_PER_WEEK;
    const midnight = (Math.floor(second / SECONDS_PER_DAY) + 1) * SECONDS_PER_DAY;
    return {
      state: "on",
      attributes: { editable: true, next_event: at(Math.min(end, midnight)), ...running.data },
    };
  }

  const next = nextStartAfter(blocks, second);

  return {
    state: "off",
    attributes: { editable: true, ...(next === null ? {} : { next_event: at(next) }) },
  };
}

/** What HA's action `schedule.get_schedule` answers: the week of each schedule, by entity ID. */
export function scheduleWeeks({
  ha,
  entityIds,
}: {
  ha: FakeHaData;
  entityIds: string[];
}): Record<string, Payload> {
  const weeks = entityIds.flatMap((entityId): [string, Payload][] => {
    const entry = ha.registry.get(entityId);
    if (!entry || !ha.states.has(entityId)) return [];
    const item = ha.helperItems.get(`${SCHEDULE_TYPE}.${entry.unique_id}`) ?? {};

    return [[entityId, Object.fromEntries(WEEKDAYS.map((day) => [day, item[day] ?? []]))]];
  });

  return structuredClone(Object.fromEntries(weeks));
}

/** Puts the state of a schedule after it was created, changed or seeded. */
export function applyScheduleState({
  ha,
  entityId,
  item,
}: {
  ha: FakeHaData;
  entityId: string;
  item: Payload;
}): void {
  const oldState = ha.states.get(entityId);
  if (!oldState) return;

  const kept = Object.fromEntries(
    Object.entries(oldState.attributes).filter(([key]) => OWN_ATTRIBUTES.includes(key)),
  );
  const { state, attributes } = scheduleStateOf(item);
  const newState = {
    ...oldState,
    state,
    attributes: { ...attributes, ...kept },
    ...(state === oldState.state ? {} : { last_changed: new Date().toISOString() }),
  };
  ha.states.set(entityId, newState);
  emit({
    ha,
    eventType: "state_changed",
    data: { entity_id: entityId, old_state: oldState, new_state: newState },
  });
}
