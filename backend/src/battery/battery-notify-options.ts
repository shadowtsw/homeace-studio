import { isRecord } from "../common/utils/record";
import type { HaEntityRegistryEntry } from "../ha/ha.types";
import { MAX_LOW_PERCENT, MIN_LOW_PERCENT } from "./battery.constants";
import { isValidTime } from "./battery-notify";
import {
  NOTIFY_EVERY_HOURS,
  NOTIFY_LANGUAGES,
  NOTIFY_REPEAT,
  MAX_NOTIFY_TARGETS,
  PHONE_SERVICE_PREFIX,
  type NotifyLanguage,
  type NotifyOptions,
  type NotifyRecord,
  type NotifyTarget,
} from "./battery-notify.model";

const SERVICE = /^notify\.[a-z0-9_]+$/;
const MAX_MESSAGE_LENGTH = 200;
const CONFIG_KEY = /^[A-Za-z0-9_-]{1,64}$/;
const ENTITY_ID = /^automation\.[a-z0-9_]+$/;
/** Automations from automations.yaml register under this platform with their config id. */
const AUTOMATION_PLATFORM = "automation";

function targetOf(raw: unknown): NotifyTarget | null {
  if (!isRecord(raw)) return null;
  if (raw.kind === "allPhones" || raw.kind === "persistent") return { kind: raw.kind };
  if (raw.kind === "service" && typeof raw.service === "string" && SERVICE.test(raw.service)) {
    return { kind: "service", service: raw.service };
  }
  return null;
}

/**
 * The targets as a clean list: known kinds only, each once, at most MAX_NOTIFY_TARGETS; with "all
 * phones" the single phones go (it covers them). Reads the list (`targets`) and the single target
 * stored before 0.15.0-preview.3 (`target`). Empty when nothing usable is left.
 */
export function targetsOf(raw: Record<string, unknown>): NotifyTarget[] {
  let given: unknown[] = [];
  if (Array.isArray(raw.targets)) given = raw.targets;
  else if (raw.target !== undefined) given = [raw.target];
  const seen = new Set<string>();
  const targets: NotifyTarget[] = [];
  for (const item of given.slice(0, MAX_NOTIFY_TARGETS * 2)) {
    const target = targetOf(item);
    const key = JSON.stringify(target);
    if (!target || seen.has(key)) continue;
    seen.add(key);
    targets.push(target);
  }
  const hasAllPhones = targets.some((target) => target.kind === "allPhones");
  return targets
    .filter(
      (target) =>
        !hasAllPhones ||
        target.kind !== "service" ||
        !target.service.startsWith(PHONE_SERVICE_PREFIX),
    )
    .slice(0, MAX_NOTIFY_TARGETS);
}

/**
 * The notification settings as they may be used, or null when anything is off. Runs on the request
 * (after the DTO) and on every read of the overlay; the target is checked against HA's services
 * separately when the automation is made.
 */
export function normalizeNotifyOptions(raw: unknown): NotifyOptions | null {
  if (!isRecord(raw)) return null;

  const targets = targetsOf(raw);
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

  if (!targets.length || !isPercent || !isRepeat || !isLanguage || !isHours || !isQuiet)
    return null;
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
    targets,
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

/**
 * The record with the automation's entity ID as HA has it now. The entity ID can be renamed (in
 * HomeAce or in HA), its config id (`key`) stays, so the registry entry with that id is the truth.
 */
export function withCurrentEntityId({
  record,
  registry,
}: {
  record: NotifyRecord;
  registry: readonly Pick<HaEntityRegistryEntry, "entity_id" | "platform" | "unique_id">[];
}): NotifyRecord {
  const entry = registry.find(
    (item) => item.platform === AUTOMATION_PLATFORM && item.unique_id === record.key,
  );
  if (!entry || entry.entity_id === record.entityId || !ENTITY_ID.test(entry.entity_id)) {
    return record;
  }
  return { ...record, entityId: entry.entity_id };
}
