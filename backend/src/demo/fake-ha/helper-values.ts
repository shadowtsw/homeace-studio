import {
  readHelperValue,
  valueHelperKindOf,
  type CounterHelperValue,
} from "../../core/helpers/helperValue";
import { HaCommandError } from "../../ha/ha-command.error";
import type { HaState } from "../../ha/ha.types";
import { setState, type FakeHaData } from "./data";
import { DOMAIN_SEPARATOR, ERROR_CODE, text, type Payload } from "./shared";

// The services that set a helper's value, as HA answers them (docs/features/helpers.md, Value): a
// number outside its limits and an option it has not are refused, a text of the wrong length and a
// timer command that does not fit are ignored without a word. Unlike HA, a started timer never runs
// out, and a text's pattern is not checked: anybody can type one into the demo.

const STATE_UNKNOWN = "unknown";
const TIMER = { idle: "idle", active: "active", paused: "paused" } as const;
const MIDNIGHT = "00:00:00";
const DATE_LENGTH = 10;

type NewHelperState = { state: string; attributes: Payload };

/** Whether these services belong to one of the helpers with a value. */
export function isHelperValueDomain(domain: unknown): boolean {
  return valueHelperKindOf(`${text(domain)}${DOMAIN_SEPARATOR}`) !== null;
}

/** State and attributes HA gives a helper that was just created with these settings. */
export function newHelperState({
  type,
  stored,
}: {
  type: string;
  stored: Payload;
}): NewHelperState {
  const { initial, min, max, step, mode, pattern, options } = stored;
  switch (type) {
    case "input_boolean":
      return { state: "off", attributes: {} };
    case "input_number": {
      const attributes = { min, max, step, mode, initial };
      const { unit_of_measurement: unit } = stored;
      return {
        state: String(initial ?? min),
        attributes: { ...attributes, ...(unit === undefined ? {} : { unit_of_measurement: unit }) },
      };
    }
    case "input_text":
      return {
        state: typeof initial === "string" ? initial : STATE_UNKNOWN,
        attributes: { min, max, mode, pattern: pattern ?? null },
      };
    case "input_select": {
      const first: unknown = Array.isArray(options) ? options[0] : undefined;
      return { state: text(initial) || text(first) || STATE_UNKNOWN, attributes: { options } };
    }
    case "input_datetime":
      return newDatetimeState(stored);
    case "counter": {
      const { minimum, maximum } = stored;
      return { state: String(initial), attributes: { initial, step, minimum, maximum } };
    }
    case "timer":
      return { state: TIMER.idle, attributes: { duration: shortDuration(text(stored.duration)) } };
    default:
      return { state: STATE_UNKNOWN, attributes: {} };
  }
}

function newDatetimeState({ has_date: hasDate, has_time: hasTime }: Payload): NewHelperState {
  const today = new Date().toISOString().slice(0, DATE_LENGTH);
  const state = [hasDate ? today : "", hasTime ? MIDNIGHT : ""].filter(Boolean).join(" ");

  return { state, attributes: { has_date: Boolean(hasDate), has_time: Boolean(hasTime) } };
}

/** HA writes "00:05:00" as "0:05:00". */
function shortDuration(duration: string): string {
  return duration.replace(/^0(?=\d:)/, "");
}

export type HelperServiceOptions = {
  ha: FakeHaData;
  entityId: string;
  service: string;
  data: Payload;
};

/** One service call on one helper. */
export function callHelperService({ ha, entityId, service, data }: HelperServiceOptions): void {
  const state = ha.states.get(entityId);
  const kind = valueHelperKindOf(entityId);
  if (!state || !kind) return;

  if (kind === "timer") {
    callTimer({ ha, state, service, data });
    return;
  }

  const value = nextValue({ state, service, data });
  if (value !== null) setState({ ha, entityId, value });
}

type NextValueOptions = { state: HaState; service: string; data: Payload };

/** The new state, or null when HA leaves the old one without a word. */
function nextValue({ state, service, data }: NextValueOptions): string | null {
  const kind = valueHelperKindOf(state.entity_id);
  const current = kind && readHelperValue({ kind, state });
  if (!current?.isAvailable) return null;

  switch (current.kind) {
    case "input_number":
      return service === "set_value"
        ? String(requireBetween({ value: Number(data.value), ...current }))
        : null;
    case "input_text": {
      const value = text(data.value);
      const { length } = [...value];
      return service === "set_value" && length >= current.min && length <= current.max
        ? value
        : null;
    }
    case "input_select":
      if (service !== "select_option") return null;
      if (current.options.includes(text(data.option))) return text(data.option);
      throw new HaCommandError("home_assistant_error", `Invalid option: ${text(data.option)}`);
    case "input_datetime": {
      if (service !== "set_datetime") return null;
      const { hasDate, hasTime, date, time } = current;
      const parts = [
        hasDate ? text(data.date ?? date) : "",
        hasTime ? text(data.time ?? time) : "",
      ];
      return parts.filter(Boolean).join(" ");
    }
    case "counter":
      return nextCount({ current, service, data });
    case "timer":
      return null;
  }
}

type NextCountOptions = { current: CounterHelperValue; service: string; data: Payload };

function nextCount({ current, service, data }: NextCountOptions): string | null {
  const { step, min, max, initial } = current;
  const now = current.now ?? 0;
  const inLimits = (value: number): string =>
    String(Math.max(min ?? value, Math.min(max ?? value, value)));

  switch (service) {
    case "increment":
      return inLimits(now + step);
    case "decrement":
      return inLimits(now - step);
    case "reset":
      return inLimits(initial ?? 0);
    case "set_value":
      return String(requireBetween({ value: Number(data.value), min: min ?? -Infinity, max }));
    default:
      return null;
  }
}

function requireBetween({
  value,
  min,
  max,
}: {
  value: number;
  min: number;
  max: number | null;
}): number {
  if (value >= min && value <= (max ?? value)) return value;

  throw new HaCommandError(ERROR_CODE.invalid, `Invalid value: ${value} (range ${min} - ${max})`);
}

type TimerOptions = { ha: FakeHaData; state: HaState; service: string; data: Payload };

function callTimer({ ha, state, service, data }: TimerOptions): void {
  const entityId = state.entity_id;
  const shown = text((state.attributes as Payload).duration);
  const isIdle = state.state === TIMER.idle;
  const configured = isIdle ? shown : (ha.timerDurations.get(entityId) ?? shown);

  if (service === "start") {
    ha.timerDurations.set(entityId, configured);
    const own = data.duration === undefined ? null : shortDuration(text(data.duration));
    const duration = own ?? shown;
    const attributes = { duration, remaining: duration };
    setState({ ha, entityId, value: TIMER.active, attributes });
  }
  if (service === "pause" && state.state === TIMER.active) {
    setState({ ha, entityId, value: TIMER.paused });
  }
  if ((service === "cancel" || service === "finish") && !isIdle) {
    const attributes = { duration: configured, remaining: undefined };
    setState({ ha, entityId, value: TIMER.idle, attributes });
  }
}
