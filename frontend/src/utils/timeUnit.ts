/** The units of time the app has its own short words for (`flow.units`). */
export type TimeUnit = "days" | "hours" | "minutes" | "seconds";

export type TimeUnitWords = Record<TimeUnit, string>;

/**
 * How HA's service fields and blueprint authors write a unit of time: HA's own `light.turn_on`
 * says `transition` is in "seconds". Lower case, outer spaces ignored. "m" is left out: it is also
 * metres.
 */
const TIME_UNITS: Record<string, TimeUnit> = {
  d: "days",
  day: "days",
  days: "days",
  h: "hours",
  hour: "hours",
  hours: "hours",
  min: "minutes",
  mins: "minutes",
  minute: "minutes",
  minutes: "minutes",
  s: "seconds",
  sec: "seconds",
  secs: "seconds",
  second: "seconds",
  seconds: "seconds",
};

/**
 * The unit a field names, as the app writes it: a unit of time in the app's own short words (a
 * German page said "Übergang 30 seconds"), every other unit as it is ("°C", "%", "lx").
 *
 * @example shownUnit("seconds", { days: "d", hours: "h", minutes: "min", seconds: "s" }) // "s"
 */
export function shownUnit(unit: string, words: TimeUnitWords): string {
  const time = TIME_UNITS[unit.trim().toLowerCase()];
  return time ? words[time] : unit;
}
