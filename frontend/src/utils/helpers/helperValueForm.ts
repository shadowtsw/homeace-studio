/**
 * What the form of the tab "Wert" (0.18) holds and whether it can be set, against what HA has now.
 * The rules about HA are core's `checkHelperValue`, the same the backend runs.
 */

import type {
  AvailableHelperValue,
  CounterHelperValue,
  DatetimeHelperValue,
  NumberHelperValue,
  TextHelperValue,
  TimerHelperValue,
} from "@/core/helpers/helperValue";
import { HELPER_VALUE_COMMAND } from "@/core/helpers/helperValue";
import { checkHelperValue, type HelperValueProblemCode } from "@/core/helpers/helperValueCheck";
import { toMilliseconds } from "@/utils/flow/duration";

/** What the user typed; a field left out follows HA. */
export type HelperValueDraft = {
  value?: string;
  date?: string;
  time?: string;
  duration?: string;
  /** A number field holds characters the browser cannot read as a number ("-", "1e"). */
  isUnreadable?: boolean;
};

export type FormProblemCode =
  HelperValueProblemCode | "pattern" | "patternUnreadable" | "patternSlow";

export type FormCheck =
  /** `value`: what goes to HA; undefined for a timer that starts with its own duration. */
  | { state: "ok"; value: unknown }
  | { state: "same" }
  | { state: "empty" }
  /** The pattern has yet to say, which only `usePatternCheck` asks: never set from here. */
  | { state: "unchecked"; value: string; pattern: string; text: string; isSecret: boolean }
  /** The pattern is being asked. */
  | { state: "checking" }
  | { state: "problem"; code: FormProblemCode; limit?: number };

/** The values typed into a field. */
export type TypedHelperValue =
  NumberHelperValue | TextHelperValue | DatetimeHelperValue | CounterHelperValue;

const NO_SECONDS = ":00";
const TIME_WITH_SECONDS_LENGTH = 8;

/** "07:30:00" as the time field shows it; seconds only when there are some. */
export const shownTime = (time: string | null): string =>
  time?.length === TIME_WITH_SECONDS_LENGTH && time.endsWith(NO_SECONDS)
    ? time.slice(0, -NO_SECONDS.length)
    : (time ?? "");

/** What the value field shows. */
export function shownValue(current: TypedHelperValue, draft: HelperValueDraft): string {
  if (current.kind === "input_datetime") return "";
  return draft.value ?? String(current.now ?? "");
}

export function checkDraft({
  current,
  draft,
}: {
  current: TypedHelperValue;
  draft: HelperValueDraft;
}): FormCheck {
  if (current.kind === "input_datetime") return checkDatetime(current, draft);
  if (current.kind === "input_text") return checkText(current, draft);
  if (draft.isUnreadable) return { state: "problem", code: "number" };

  const typed = shownValue(current, draft).trim();
  if (typed === "") return { state: "empty" };
  const value = Number(typed);
  if (value === current.now) return { state: "same" };

  return ask(current, value);
}

function checkText(current: TextHelperValue, draft: HelperValueDraft): FormCheck {
  // Nothing typed yet and HA knows no text: an empty text is only set when it was typed away
  if (draft.value === undefined && current.now === null) return { state: "empty" };
  const text = draft.value ?? current.now ?? "";
  if (text === current.now) return { state: "same" };

  const checked = ask(current, text);
  if (checked.state !== "ok" || current.pattern === null) return checked;

  const { pattern, isSecret } = current;
  return { state: "unchecked", value: text, pattern, text, isSecret };
}

function checkDatetime(current: DatetimeHelperValue, draft: HelperValueDraft): FormCheck {
  const { hasDate, hasTime } = current;
  const date = draft.date ?? current.date ?? "";
  const time = draft.time ?? shownTime(current.time);
  if ((hasDate && !date) || (hasTime && !time)) return { state: "empty" };

  const isSameDate = !hasDate || date === current.date;
  const isSameTime = !hasTime || shownTime(current.time) === shownTime(time);
  if (isSameDate && isSameTime) return { state: "same" };

  return ask(current, { ...(hasDate ? { date } : {}), ...(hasTime ? { time } : {}) });
}

function ask(current: AvailableHelperValue, value: unknown): FormCheck {
  const checked = checkHelperValue({ current, command: HELPER_VALUE_COMMAND.set, value });
  if (checked.isOk) return { state: "ok", value };

  return { state: "problem", ...checked.problem };
}

/** "Starten": with its own duration unless another length was typed. */
export function checkTimerStart({
  current,
  draft,
}: {
  current: TimerHelperValue;
  draft: HelperValueDraft;
}): FormCheck {
  const { duration } = draft;
  const isOwn =
    duration === undefined || toMilliseconds(duration) === toMilliseconds(current.duration);
  const value = isOwn ? undefined : duration;
  const checked = checkHelperValue({ current, command: HELPER_VALUE_COMMAND.start, value });
  if (checked.isOk) return { state: "ok", value };

  return { state: "problem", ...checked.problem };
}
