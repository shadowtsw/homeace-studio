import type { BlockChip, BlockSection, DisplayBlock } from "@/types/editor";
import { isRecord } from "@/utils/record";

import { formatDuration, formatReadable } from "../formatValue";
import { asText, baseBlock, type BlockOptions, type Context, type Raw } from "./context";

/**
 * Device triggers, conditions and actions: shown in HA's words, never changed. Each integration
 * brings its own kinds ("turned_on", "notify"), which HA only describes when asked per device.
 */

const DEVICE_ICON = "mdi-devices";

/** Keys before `device_id` in HA's order of steps (`ACTIONS_MAP`): with one of them it is that step. */
const BEFORE_DEVICE = ["delay", "wait_template", "condition", "and", "or", "not", "event"];

/** What says which device block it is, and what every block may have; the rest are its fields. */
const OWN_KEYS = new Set([
  "device_id",
  "domain",
  "entity_id",
  "type",
  "subtype",
  "trigger",
  "platform",
  "condition",
  "id",
  "alias",
  "enabled",
  "continue_on_error",
  "variables",
  "metadata",
  "note",
]);

/** HA's duration field of device triggers and conditions ("for 5 s"). */
const DURATION_FIELD = "for";
const ENTITY_PLACEHOLDER = "entity_name";
const PLACEHOLDER = /\{(\w+)\}/g;
const ENTITY_ID_SEPARATOR = ".";

/** An own key of the record, not one of its prototype ("constructor", "__proto__"). */
function hasOwnKey(record: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

/** An own text entry of a record from outside (config, HA's words), never one of its prototype. */
function ownText(record: unknown, key: string): string | undefined {
  if (!isRecord(record) || !hasOwnKey(record, key)) return undefined;

  return asText(record[key]);
}

/** HA takes a device and the integration's domain as the mark of all three kinds. */
export function isDeviceBlock(raw: Raw): boolean {
  return typeof raw.device_id === "string" && typeof raw.domain === "string";
}

/** A step HA runs as a device action: by its `device_id`, unless a key before it says otherwise. */
export function isDeviceAction(raw: Raw): boolean {
  return isDeviceBlock(raw) && !BEFORE_DEVICE.some((key) => key in raw);
}

/** The integrations of every device block in a config, each once: whose words HA has to send. */
export function deviceDomainsIn(config: unknown): string[] {
  const domains = new Set<string>();
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    if (!isRecord(value)) return;
    if (isDeviceBlock(value)) domains.add(value.domain as string);
    Object.values(value).forEach(visit);
  };

  visit(config);

  return [...domains];
}

/** Fills HA's placeholders in one pass, so a name like "{subtype}" stays as it is. */
function fill(template: string, values: Record<string, string>): string {
  return template.replace(PLACEHOLDER, (match, name: string) => ownText(values, name) ?? match);
}

/** The entity of a device block, as HA's own editor names it. */
type DeviceEntity = {
  /** For HA's sentence: the name, the entity ID, or "<unknown entity>". */
  name: string;
  /** For its own chip. */
  text: string;
  isSet: boolean;
  isGone: boolean;
};

function entityOf({ value, context }: { value: unknown; context: Context }): DeviceEntity {
  const unknown = context.texts.unknownEntity ?? context.texts.entity;
  const unknownName = `<${unknown}>`;

  if (typeof value !== "string" || value === "") {
    return { name: unknownName, text: unknown, isSet: false, isGone: false };
  }

  const isEntityId = value.includes(ENTITY_ID_SEPARATOR);
  const { entities } = context.devices;
  const isDescribed = isRecord(entities) && hasOwnKey(entities, value);
  const resolved = isDescribed ? entities[value] : undefined;

  // HA no longer has it: an entity ID stays readable, a registry ID says nothing to anyone
  if (resolved === null) {
    if (isEntityId) return { name: value, text: value, isSet: true, isGone: true };
    return { name: unknownName, text: unknown, isSet: true, isGone: true };
  }

  const entityId = typeof resolved === "string" ? resolved : isEntityId ? value : null;
  if (entityId === null) return { name: unknownName, text: unknown, isSet: true, isGone: false };

  const name = ownText(context.names, entityId) ?? entityId;
  return { name, text: name, isSet: true, isGone: false };
}

function deviceChips({ value, context }: { value: unknown; context: Context }): BlockChip[] {
  if (typeof value !== "string") return [];

  const { names } = context.devices;
  const label = context.texts.labels.device;
  const isGone = isRecord(names) && hasOwnKey(names, value) && names[value] === null;
  const chip: BlockChip = { kind: "entity", label, text: ownText(names, value) ?? value };

  return [isGone ? { ...chip, isGone } : chip];
}

/** A duration as such; anything else in words, as in every other chip ("actions: … (2)"). */
function fieldText({
  field,
  value,
  context,
}: {
  field: string;
  value: unknown;
  context: Context;
}): string {
  if (field === DURATION_FIELD) return formatDuration({ value, texts: context.texts });

  return formatReadable({ value, texts: context.texts });
}

/** The integration's own fields, in the order of the config, named with HA's words. */
function fieldChips({
  raw,
  words,
  context,
}: {
  raw: Raw;
  words: unknown;
  context: Context;
}): BlockChip[] {
  return Object.entries(raw)
    .filter(([field]) => !OWN_KEYS.has(field))
    .map(([field, value]) => ({
      kind: "value",
      label: ownText(words, `extra_fields.${field}`) ?? field,
      text: fieldText({ field, value, context }),
    }));
}

export type DeviceBlockOptions = BlockOptions & { section: BlockSection };

/**
 * A device trigger, condition or action: HA's sentence with the entity's name (as HA's own editor
 * shows it), the device by name, then its fields. Without HA's words for it the title is HA's word
 * for "device", and the kind follows as text. Nothing can be changed; saving keeps it as it is.
 */
export function deviceBlock({ section, raw, id, context }: DeviceBlockOptions): DisplayBlock {
  const domain = asText(raw.domain) ?? "";
  const type = asText(raw.type) ?? "";
  const subtype = asText(raw.subtype);
  const allWords = context.devices.words;
  const words: unknown =
    isRecord(allWords) && hasOwnKey(allWords, domain) ? allWords[domain] : undefined;
  const entity = entityOf({ value: raw.entity_id, context });
  const sentence = ownText(words, `${section}_type.${type}`);
  const subtypeText = subtype ? (ownText(words, `${section}_subtype.${subtype}`) ?? subtype) : "";
  const title = sentence
    ? fill(sentence, { [ENTITY_PLACEHOLDER]: entity.name, subtype: subtypeText })
    : (context.texts.labels.device ?? domain);
  const isNamed = sentence?.includes(`{${ENTITY_PLACEHOLDER}}`) ?? false;
  const entityChip: BlockChip = { kind: "entity", label: context.texts.entity, text: entity.text };
  const entityChips = entity.isSet && (entity.isGone || !isNamed) ? [entityChip] : [];
  const kindText = subtype ? `"${subtype}" ${type}` : type;

  const block = baseBlock({ section, icon: DEVICE_ICON, title, id, raw });
  block.readOnly = "device";
  block.chips = [
    ...deviceChips({ value: raw.device_id, context }),
    ...entityChips.map((chip) => (entity.isGone ? { ...chip, isGone: true } : chip)),
    ...(sentence || !kindText ? [] : [{ kind: "text" as const, text: kindText }]),
    ...fieldChips({ raw, words, context }),
  ];

  return block;
}
