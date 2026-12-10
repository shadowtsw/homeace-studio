import { dayOf, endDayOf, spansDays, type ScheduleBlock } from "@/core/schedules/scheduleBlocks";
import {
  SECONDS_PER_DAY,
  SECONDS_PER_HOUR,
  SECONDS_PER_MINUTE,
  WEEKDAYS,
  type ScheduleData,
} from "@/core/schedules/scheduleFormat";
import { shownTime } from "@/core/schedules/scheduleTime";
import type { ScheduleEditorProblem } from "@/composables/schedules/useScheduleEditor";
import { formatNumber } from "@/utils/formatNumber";

/** vue-i18n's `t` as the texts here need it. */
export type Translate = (key: string, params?: Record<string, unknown>) => string;

/** "Mo" for day 0. */
export function dayShort(t: Translate, day: number): string {
  return t(`schedule.daysShort.${WEEKDAYS[((day % 7) + 7) % 7]}`);
}

export function dayLong(t: Translate, day: number): string {
  return t(`schedule.days.${WEEKDAYS[((day % 7) + 7) % 7]}`);
}

/** Time of a second of the week: "06:30"; an end at midnight "24:00". */
export function startText(block: Pick<ScheduleBlock, "start">): string {
  return shownTime(block.start % SECONDS_PER_DAY);
}

export function endText(block: Pick<ScheduleBlock, "end">): string {
  const second = block.end % SECONDS_PER_DAY;
  return shownTime(second === 0 ? SECONDS_PER_DAY : second);
}

/** "06:00–08:00" */
export function timesText(block: ScheduleBlock): string {
  return `${startText(block)}–${endText(block)}`;
}

/** "Mo 06:00–08:00", over midnight "Fr 16:30 – Sa 01:00". */
export function rangeText(t: Translate, block: ScheduleBlock): string {
  if (spansDays(block)) {
    return t("schedule.rangeDays", {
      fromDay: dayShort(t, dayOf(block.start)),
      from: startText(block),
      toDay: dayShort(t, endDayOf(block)),
      to: endText(block),
    });
  }
  return t("schedule.range", {
    day: dayShort(t, dayOf(block.start)),
    from: startText(block),
    to: endText(block),
  });
}

/** "2 Std. 30 Min." */
export function durationText(t: Translate, seconds: number): string {
  const hours = Math.floor(seconds / SECONDS_PER_HOUR);
  const minutes = Math.round((seconds % SECONDS_PER_HOUR) / SECONDS_PER_MINUTE);
  return [
    hours ? t("schedule.hours", { count: hours }) : "",
    minutes ? t("schedule.minutes", { count: minutes }) : "",
  ]
    .filter(Boolean)
    .join(" ");
}

/** One value as the UI shows it: numbers in the UI language, yes/no in words. */
export function valueText({
  t,
  locale,
  value,
}: {
  t: Translate;
  locale: string;
  value: unknown;
}): string {
  if (typeof value === "boolean") return t(value ? "schedule.extras.yes" : "schedule.extras.no");
  if (typeof value === "number") return formatNumber({ value, locale });
  return String(value);
}

/** "modus: Komfort · temperatur: 21,5" */
export function dataText({
  t,
  locale,
  data,
}: {
  t: Translate;
  locale: string;
  data: ScheduleData;
}): string {
  return Object.entries(data)
    .map(([key, value]) => `${key}: ${valueText({ t, locale, value })}`)
    .join(" · ");
}

/** Why something did not happen, in the user's language. */
export function problemText({
  t,
  problem,
  max,
}: {
  t: Translate;
  problem: ScheduleEditorProblem;
  max: { blocks: number; extras: number };
}): string {
  const why = (code: ScheduleEditorProblem["code"]): string => {
    if (code === "overlap" && problem.hit) {
      return t("schedule.why.overlap", { range: rangeText(t, problem.hit) });
    }
    return t(`schedule.why.${code}`, {
      key: problem.key ?? "",
      max: code === "tooManyExtras" ? max.extras : max.blocks,
    });
  };
  if (problem.code === "noHour") {
    return t("schedule.why.noHour", { why: problem.hit ? why("overlap") : why("tooManyBlocks") });
  }
  if (problem.code === "dayNotFree") {
    return t("schedule.why.dayNotFree", {
      day: dayShort(t, problem.day ?? 0),
      why: problem.hit ? why("overlap") : why("tooManyBlocks"),
    });
  }
  return why(problem.code);
}

/** "Fr 16:30" for a start, "Sa 01:00" or "Fr 24:00" for an end (seconds of the week). */
export function momentText(t: Translate, second: number, isEnd = false): string {
  return isEnd
    ? `${dayShort(t, endDayOf({ end: second }))} ${endText({ end: second })}`
    : `${dayShort(t, dayOf(second))} ${startText({ start: second })}`;
}
