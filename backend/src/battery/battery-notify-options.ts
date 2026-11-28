import { isRecord } from "../common/utils/record";
import { MAX_LOW_PERCENT, MIN_LOW_PERCENT } from "./battery.constants";
import { isValidTime } from "./battery-notify";
import {
  NOTIFY_EVERY_HOURS,
  NOTIFY_LANGUAGES,
  NOTIFY_REPEAT,
  type NotifyLanguage,
  type NotifyOptions,
  type NotifyRecord,
  type NotifyTarget,
} from "./battery-notify.model";

const SERVICE = /^notify\.[a-z0-9_]+$/;
const MAX_MESSAGE_LENGTH = 200;
const CONFIG_KEY = /^[A-Za-z0-9_-]{1,64}$/;
const ENTITY_ID = /^automation\.[a-z0-9_]+$/;

function targetOf(raw: unknown): NotifyTarget | null {
  if (!isRecord(raw)) return null;
  if (raw.kind === "allPhones" || raw.kind === "persistent") return { kind: raw.kind };
  if (raw.kind === "service" && typeof raw.service === "string" && SERVICE.test(raw.service)) {
    return { kind: "service", service: raw.service };
  }
  return null;
}

/**
 * The notification settings as they may be used, or null when anything is off. Runs on the request
 * (after the DTO) and on every read of the overlay; the target is checked against HA's services
 * separately when the automation is made.
 */
export function normalizeNotifyOptions(raw: unknown): NotifyOptions | null {
  if (!isRecord(raw)) return null;

  const target = targetOf(raw.target);
  const { percent, everyHours, quiet } = raw;
  const isPercent =
    typeof percent === "number" &&
    Number.isInteger(percent) &&
    percent >= MIN_LOW_PERCENT &&
    percent <= MAX_LOW_PERCENT;
  const isRepeat = Object.values<unknown>(NOTIFY_REPEAT).includes(raw.repeat);
  const isLanguage = (NOTIFY_LANGUAGES as readonly unknown[]).includes(raw.language);
  const isHours = (NOTIFY_EVERY_HOURS as readonly unknown[]).includes(everyHours);
  const isQuiet =
    quiet === null ||
    (isRecord(quiet) &&
      typeof quiet.from === "string" &&
      typeof quiet.to === "string" &&
      isValidTime(quiet.from) &&
      isValidTime(quiet.to) &&
      quiet.from !== quiet.to);

  if (!target || !isPercent || !isRepeat || !isLanguage || !isHours || !isQuiet) return null;
  if (raw.scope !== "all" && raw.scope !== "used") return null;
  if (
    typeof raw.message !== "string" ||
    typeof raw.silent !== "boolean" ||
    typeof raw.again !== "boolean"
  ) {
    return null;
  }

  return {
    percent,
    scope: raw.scope,
    target,
    message: raw.message.slice(0, MAX_MESSAGE_LENGTH),
    silent: raw.silent,
    repeat: raw.repeat as NotifyOptions["repeat"],
    everyHours: everyHours as number,
    again: raw.again,
    quiet: isRecord(quiet) ? { from: String(quiet.from), to: String(quiet.to) } : null,
    language: raw.language as NotifyLanguage,
  };
}

/** The remembered automation, or null when the stored one is unusable. */
export function normalizeNotifyRecord(raw: unknown): NotifyRecord | null {
  if (!isRecord(raw)) return null;
  const options = normalizeNotifyOptions(raw.options);
  const { key, entityId } = raw;
  if (!options || typeof key !== "string" || typeof entityId !== "string") return null;
  if (!CONFIG_KEY.test(key) || !ENTITY_ID.test(entityId)) return null;
  return { key, entityId, options };
}
