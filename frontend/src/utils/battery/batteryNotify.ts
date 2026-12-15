import type { BatteryDevice, NotifyOptions, NotifyTarget } from "@/services/batteryService";
import { capitalize } from "@/utils/text";

/** For "bei jeder Prüfung": every this many hours (as the backend accepts). */
export const NOTIFY_EVERY_HOURS = [1, 3, 6, 12] as const;
/** "Einmal pro Gerät" reports again at these lower steps, when they are below the threshold. */
export const NOTIFY_AGAIN_STEPS = [10, 5] as const;
export const NOTIFY_REPEAT = ["once", "daily", "every"] as const;
/** Above this many messages a day the dialog warns (owner's choice in the dummy, Stand 7). */
export const NOTIFY_WARN_PER_DAY = 6;
export const NOTIFY_DEFAULT_QUIET = { from: "22:00", to: "07:00" } as const;

/** The four placeholders the backend knows; the dialog shows them in the user's language. */
export const NOTIFY_TOKENS = ["device", "area", "level", "threshold"] as const;
export type NotifyToken = (typeof NOTIFY_TOKENS)[number];
export type NotifyTokenWords = Record<NotifyToken, string>;

const PHONE_SERVICE_PREFIX = "notify.mobile_app_";
const MINUTES_PER_DAY = 24 * 60;

export function againSteps(percent: number): number[] {
  return NOTIFY_AGAIN_STEPS.filter((step) => step < percent);
}

/** One key per target, for a select. */
export function targetKey(target: NotifyTarget): string {
  return target.kind === "service" ? `service:${target.service}` : target.kind;
}

export function isPhoneService(target: NotifyTarget): boolean {
  return target.kind === "service" && target.service.startsWith(PHONE_SERVICE_PREFIX);
}

/**
 * The phone's name: the device name the backend found as it is, a bare service name made readable.
 *
 * @example phoneName("pixel_8") // "Pixel 8"; phoneName("Tims iPhone") // "Tims iPhone"
 */
export function phoneName(label: string): string {
  if (!/^[a-z0-9_]+$/.test(label)) return label;
  const spaced = label.replace(/_/g, " ").trim();
  return capitalize(spaced);
}

/**
 * The message as the backend reads it: the placeholders in the user's language ({Gerät}) become
 * the backend's ({device}); the backend's own also work.
 *
 * @example toBackendMessage("{Gerät} hat {Stand}", { device: "Gerät", level: "Stand", … }) // "{device} hat {level}"
 */
export function toBackendMessage(message: string, words: NotifyTokenWords): string {
  return NOTIFY_TOKENS.reduce(
    (text, token) => text.split(`{${words[token]}}`).join(`{${token}}`),
    message,
  );
}

/** Brackets around the area; without one they go, like in the automation (backend). */
const AREA_IN_BRACKETS = / ?\(\{area\}\)/g;

/** The message filled in for the preview, with either spelling of the placeholders. */
export function fillMessage({
  message,
  words,
  values,
}: {
  message: string;
  words: NotifyTokenWords;
  values: Record<NotifyToken, string>;
}): string {
  const template = toBackendMessage(message, words);
  const fitting = values.area ? template : template.replace(AREA_IN_BRACKETS, "");

  return NOTIFY_TOKENS.reduce(
    (text, token) => text.split(`{${token}}`).join(values[token]),
    fitting,
  ).trim();
}

export type NotifyHit = {
  device: BatteryDevice;
  /** "percent": below the threshold; "low": the device itself says "schwach"; "silent". */
  reason: "percent" | "low" | "silent";
};

type HitOptions = Pick<NotifyOptions, "percent" | "scope" | "silent">;

/** Devices that would get a message right now, the lowest first (as the preview shows them). */
export function notifyHits(devices: BatteryDevice[], options: HitOptions): NotifyHit[] {
  const hits: NotifyHit[] = [];
  for (const device of devices) {
    if (!device.isWatched) continue;
    if (options.scope === "used" && !device.usedBy.length) continue;
    if (device.isSilent) {
      if (options.silent) hits.push({ device, reason: "silent" });
    } else if (device.percent !== null && device.percent < options.percent) {
      hits.push({ device, reason: "percent" });
    } else if (device.percent === null && device.reportsLow === true) {
      hits.push({ device, reason: "low" });
    }
  }
  const rank = (hit: NotifyHit): number => {
    if (hit.reason === "percent") return hit.device.percent ?? 0;
    return hit.reason === "low" ? 101 : 102;
  };
  return hits.sort((a, b) => rank(a) - rank(b));
}

const minutesOf = (time: string): number => {
  const [hours = 0, minutes = 0] = time.split(":").map(Number);
  return hours * 60 + minutes;
};

/** Minutes of the quiet time, also across midnight. */
export function quietMinutes(quiet: NotifyOptions["quiet"]): number {
  if (!quiet) return 0;
  return (minutesOf(quiet.to) - minutesOf(quiet.from) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
}

/** Messages a day with today's devices, until their batteries are changed ("einmal": none). */
export function messagesPerDay({
  options,
  hits,
}: {
  options: Pick<NotifyOptions, "repeat" | "everyHours" | "quiet">;
  hits: number;
}): number {
  if (options.repeat === "daily") return hits;
  if (options.repeat !== "every") return 0;
  const awakeHours = (MINUTES_PER_DAY - quietMinutes(options.quiet)) / 60;
  return hits * Math.ceil(awakeHours / options.everyHours);
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Both times set and different: what the backend accepts. */
export function isQuietValid(quiet: NotifyOptions["quiet"]): boolean {
  return (
    quiet === null || (TIME.test(quiet.from) && TIME.test(quiet.to) && quiet.from !== quiet.to)
  );
}
