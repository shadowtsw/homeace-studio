import { clockTime } from "@/utils/runs/runTime";

/** A moment as HA writes it: "2026-12-01T22:28:54+00:00". */
const MOMENT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;
/** The date of a helper, with or without the time: "2026-12-24 10:00:00". It has no time zone. */
const DATE = /^(\d{4})-(\d{2})-(\d{2})(?: (\d{2}:\d{2}:\d{2}))?$/;
const TIME = /^([01]\d|2[0-3]):([0-5]\d):[0-5]\d$/;
const MIDNIGHT = "00:00:00";
const DAY_MS = 86_400_000;

export type MomentTexts = {
  today: string;
  yesterday: string;
  tomorrow: string;
  /** "Heute, 23:28". */
  at: (parts: { day: string; time: string }) => string;
};

export type MomentTextOptions = {
  state: string;
  /** The state is a date or a time by its kind; a text may look like one without being it. */
  isDate: boolean;
  /** Any time of the current day. */
  now: Date;
  locale: string;
  texts: MomentTexts;
};

/**
 * A moment, date or time as people say it: "Heute, 23:28", "24. Dez.", "07:00".
 *
 * @returns null when the state is none of these.
 */
export function momentText({
  state,
  isDate,
  now,
  locale,
  texts,
}: MomentTextOptions): string | null {
  const clock = (date: Date): string => clockTime({ iso: date.toISOString(), locale });
  const day = (date: Date): string => dayText({ date, now, locale, texts });
  const moment = MOMENT.test(state) ? new Date(state) : null;

  if (moment) return isValid(moment) ? texts.at({ day: day(moment), time: clock(moment) }) : null;
  if (!isDate) return null;

  const [, year, month, date, time] = DATE.exec(state) ?? [];
  if (year && month && date) {
    const local = localDate({ year, month, date, time });
    if (!local) return null;

    return time ? texts.at({ day: day(local), time: clock(local) }) : day(local);
  }

  return TIME.test(state) ? clock(atTime({ date: now, time: state })) : null;
}

const isValid = (date: Date): boolean => !Number.isNaN(date.getTime());

const startOf = (date: Date): number =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

function atTime({ date, time }: { date: Date; time: string }): Date {
  const [hours = 0, minutes = 0, seconds = 0] = time.split(":").map(Number);

  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), hours, minutes, seconds);
}

type DateParts = { year: string; month: string; date: string; time: string | undefined };

/** Null for a day that does not exist; JavaScript would take the next one that does. */
function localDate({ year, month, date, time = MIDNIGHT }: DateParts): Date | null {
  const day = new Date(Number(year), Number(month) - 1, Number(date));
  const isReal = day.getMonth() === Number(month) - 1 && day.getDate() === Number(date);

  return isReal && TIME.test(time) ? atTime({ date: day, time }) : null;
}

function dayText({
  date,
  now,
  locale,
  texts,
}: Pick<MomentTextOptions, "now" | "locale" | "texts"> & { date: Date }): string {
  const days = Math.round((startOf(date) - startOf(now)) / DAY_MS);

  if (days === 0) return texts.today;
  if (days === 1) return texts.tomorrow;
  if (days === -1) return texts.yesterday;

  const isThisYear = date.getFullYear() === now.getFullYear();
  const year = isThisYear ? {} : { year: "numeric" as const };

  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", ...year }).format(date);
}
