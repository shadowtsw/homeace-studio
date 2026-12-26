// Copied from core/blueprints/recipe/privateContacts.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { ENTITY_ID, SHARED_ENTITIES } from "../../entityId";
import type { PrivateKind } from "./privateBits";

/**
 * More of "Bevor es rausgeht" (review 16.12., finding 4): how a person is reached (an e-mail
 * address, a phone number, a chat ID), a notify service of the home's own, and which texts surely
 * are entity IDs. Better one finding too many than one too few: each one is only a line the user
 * decides, nothing is changed by it.
 */

/** HA's notify services every home has; any other `notify.<name>` is named after this home. */
const SHARED_NOTIFY: ReadonlySet<string> = new Set([
  "notify.notify",
  "notify.send_message",
  "notify.persistent_notification",
]);
const NOTIFY_SERVICE = /^notify\.[a-z0-9_]+$/;
/** `notify.mobile_app_<phone>`: names one person's phone. */
const PHONE = /^notify\.mobile_app_[a-z0-9_]+$/;

/**
 * What an action name says about the home: a phone (`notify.mobile_app_<phone>`), another notify
 * service set up here (`notify.telegram_max`), or nothing (HA's general ones, any other action).
 */
export function notifyKindOf(action: string): Extract<PrivateKind, "phone" | "notify"> | null {
  const name = action.toLowerCase();
  if (PHONE.test(name)) return "phone";
  return NOTIFY_SERVICE.test(name) && !SHARED_NOTIFY.has(name) ? "notify" : null;
}

/** Keys under a step's `data` that say whom a message goes to (notify, telegram_bot, SMS, mail). */
const CONTACT_KEYS: ReadonlySet<string> = new Set([
  "target",
  "targets",
  "recipient",
  "recipients",
  "chat_id",
  "chat_ids",
  "phone",
  "phone_number",
  "phone_numbers",
  "email",
  "emails",
  "to",
  "cc",
  "bcc",
]);
const DATA_KEYS: ReadonlySet<string> = new Set(["data", "data_template"]);
const INDEX = /^\d+$/;

/**
 * A value whose place says it is a recipient: under one of `CONTACT_KEYS` (or in its list) inside
 * a step's `data` ("actions.0.data.target", "actions.1.data.chat_id.0"). A state trigger's `to` is
 * no recipient: it is not inside `data`.
 */
export function isContactPlace(path: string): boolean {
  const parts = path.split(".");
  while (parts.length > 0 && INDEX.test(parts.at(-1) ?? "")) parts.pop();
  const key = parts.pop() ?? "";
  return CONTACT_KEYS.has(key) && parts.some((part) => DATA_KEYS.has(part));
}

/**
 * Every part has a bound (the lengths an address may have), so the search stays linear: unbounded,
 * a long run of letters and dots without "@" took quadratic time (counter-review G13).
 */
const EMAIL =
  /[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]{1,63}){0,10}\.[A-Za-z]{2,63}/g;
/** "+49 170 1234567", "+491701234567", "+1 (555) 123-4567". */
const PHONE_INTERNATIONAL = /\+\d[\d ()/-]{6,}\d/g;
/** "0170 1234567", "030/1234567", "01701234567": a leading 0, then at least eight digits. */
const PHONE_NATIONAL = /(?<![\w.])0\d{2,5}[ /-]?\d{5,}(?![\w.])/g;

/** E-mail addresses and phone numbers in a text, as written. */
export function contactsInText(text: string): string[] {
  return [EMAIL, PHONE_INTERNATIONAL, PHONE_NATIONAL].flatMap((pattern) =>
    [...text.matchAll(pattern)].map((match) => match[0].trim()),
  );
}

/**
 * HA's entity domains: a text that is a whole ID of one of these names a thing of the home,
 * wherever it stands (`fan.bad`, `script.gute_nacht`); a file name like `snapshot.jpg` does not.
 */
const ENTITY_DOMAINS: ReadonlySet<string> = new Set([
  "ai_task",
  "air_quality",
  "alarm_control_panel",
  "assist_satellite",
  "automation",
  "binary_sensor",
  "button",
  "calendar",
  "camera",
  "climate",
  "conversation",
  "counter",
  "cover",
  "date",
  "datetime",
  "device_tracker",
  "event",
  "fan",
  "group",
  "humidifier",
  "image",
  "image_processing",
  "input_boolean",
  "input_button",
  "input_datetime",
  "input_number",
  "input_select",
  "input_text",
  "lawn_mower",
  "light",
  "lock",
  "media_player",
  "notify",
  "number",
  "person",
  "plant",
  "remote",
  "scene",
  "schedule",
  "script",
  "select",
  "sensor",
  "siren",
  "stt",
  "switch",
  "tag",
  "text",
  "time",
  "timer",
  "todo",
  "tts",
  "update",
  "vacuum",
  "valve",
  "wake_word",
  "water_heater",
  "weather",
  "zone",
]);

/** An entity ID of a domain that surely names a thing of the home (not "z.B." or "v1.2"). */
export function isThingText(text: string): boolean {
  return (
    ENTITY_ID.test(text) &&
    ENTITY_DOMAINS.has(text.split(".")[0] ?? "") &&
    !SHARED_ENTITIES.has(text)
  );
}
