import type { DisplayBlock } from "@/types/editor";
import { asList } from "@/utils/list";
import { asRecord } from "@/utils/record";

import { CLASSIC_ICON } from "../blockIcons";
import { parsePath } from "../configPath";
import { isTemplate } from "../valueEditors";
import { classicBlock, genericBlock, unknownBlock, type ClassicBlockOptions } from "./blocks";
import {
  addTarget,
  asText,
  baseBlock,
  join,
  listBlocks,
  type BlockListOptions,
  type BlockOptions,
  type Context,
  type Raw,
} from "./context";
import { deviceBlock, isDeviceBlock } from "./devices";
import { eventChips } from "./eventChips";
import { MQTT_KEY, mqttEntry } from "./mqtt";
import { OPTIONS_KEY, placeOfFields } from "./optionsPlace";
import { TRIGGER_CONDITION } from "./triggerIds";

/** The kind of a device trigger or condition; HA's catalog leaves it out. */
const DEVICE_KIND = "device";

/** Classic trigger kinds HA keeps outside the catalog, with the fields shown as chips. */
const CLASSIC_TRIGGER_FIELDS: Record<string, string[]> = {
  state: ["attribute", "from", "to", "not_from", "not_to", "for"],
  numeric_state: ["attribute", "above", "below", "value_template", "for"],
  time: ["at", "weekday"],
  time_pattern: ["hours", "minutes", "seconds"],
  sun: ["event", "offset"],
  template: ["value_template", "for"],
  event: ["event_type"],
  homeassistant: ["event"],
  tag: ["tag_id", "device_id"],
  conversation: ["command"],
  persistent_notification: ["notification_id", "update_type"],
  zone: ["zone", "event"],
  calendar: ["event", "offset"],
  geo_location: ["source", "zone", "event"],
};

/** The classic trigger kind that may also ask for data and a context of the event. */
const EVENT_TRIGGER = "event";

/** The one key of HA's list of triggers. */
const TRIGGER_LIST_KEY = "triggers";

const CLASSIC_CONDITION_FIELDS: Record<string, string[]> = {
  state: ["attribute", "state", "for"],
  numeric_state: ["attribute", "above", "below", "value_template"],
  template: ["value_template"],
  time: ["after", "before", "weekday"],
  sun: ["after", "after_offset", "before", "before_offset"],
  zone: ["zone"],
  trigger: ["id"],
};

/** Condition kinds that only group other conditions. */
const GROUP_CONDITIONS = ["and", "or", "not"];
/** Where the long form of a group keeps its conditions. */
const GROUP_LIST_KEY = "conditions";

// ---- triggers --------------------------------------------------------------------------

export function triggerBlocks({ value, path, context }: BlockListOptions): DisplayBlock[] {
  return listBlocks({
    value,
    path,
    context,
    build: ({ raw, id }) => {
      const trigger = asRecord(raw);

      return isTriggerList(trigger)
        ? triggerListBlock({ raw: trigger, id, context })
        : triggerBlock({ raw: trigger, id, context });
    },
  });
}

/** HA takes a list of triggers only with this one key: no alias, no ID, no `enabled`. */
function isTriggerList(raw: Raw): boolean {
  return TRIGGER_LIST_KEY in raw && Object.keys(raw).length === 1;
}

/** The triggers of a config as HA counts them: those in a list one after the other. */
export function flatTriggerConfigs(value: unknown): unknown[] {
  return asList(value).flatMap((item) => {
    const raw = asRecord(item);

    return isTriggerList(raw) ? asList(raw[TRIGGER_LIST_KEY]) : [item];
  });
}

/** A list in a list HA refuses, so inside it every item is a trigger. */
function triggerListBlock({ raw, id, context }: BlockOptions): DisplayBlock {
  const block = baseBlock({
    section: "trigger",
    icon: CLASSIC_ICON.trigger_list ?? "",
    title: context.texts.titles.trigger_list ?? TRIGGER_LIST_KEY,
    id,
    raw,
  });
  const path = join(id, TRIGGER_LIST_KEY);
  const blocks = listBlocks({
    value: raw[TRIGGER_LIST_KEY],
    path,
    context,
    build: (item) => triggerBlock({ raw: asRecord(item.raw), id: item.id, context }),
  });

  block.branches = [{ label: "", blocks, add: [addTarget({ section: "trigger", path })] }];
  block.isAlwaysOn = true;
  block.isWithoutDescription = true;

  return block;
}

function triggerBlock({ raw, id, context }: BlockOptions): DisplayBlock {
  const key = asText(raw.trigger) ?? asText(raw.platform) ?? "";

  if (key === DEVICE_KIND && isDeviceBlock(raw)) {
    return deviceBlock({ section: "trigger", raw, id, context });
  }

  const fields = CLASSIC_TRIGGER_FIELDS[key];
  if (fields) return placedBlock({ section: "trigger", kind: key, raw, fields, id, context });

  const description = key === MQTT_KEY ? mqttEntry(context) : undefined;

  return genericBlock({
    section: "trigger",
    key,
    raw,
    valuesKey: OPTIONS_KEY,
    id,
    context,
    description,
  });
}

// ---- conditions ------------------------------------------------------------------------

export function conditionBlocks({ value, path, context }: BlockListOptions): DisplayBlock[] {
  return listBlocks({
    value,
    path,
    context,
    build: ({ raw, id }) => conditionBlock({ value: raw, id, context }),
  });
}

export type ConditionBlockOptions = {
  /** A condition object, or a plain string (HA's shorthand for a template condition). */
  value: unknown;
  id: string;
  context: Context;
  /** It is a step of the actions, where HA also takes a template as the kind of condition. */
  isAction?: boolean;
};

export function conditionBlock({
  value,
  id,
  context,
  isAction = false,
}: ConditionBlockOptions): DisplayBlock {
  // A plain string is HA's shorthand for a template condition; editing replaces the string.
  if (typeof value === "string") {
    return templateBlock({ template: value, raw: {}, id, path: id, context });
  }

  const raw = asRecord(value);
  const key = asText(raw.condition) ?? "";
  const group = groupOf(raw);

  if (group) return groupBlock({ ...group, raw, id, context });
  if (isTemplate(key)) {
    return isAction
      ? templateBlock({ template: key, raw, id, path: join(id, "condition"), context })
      : unknownBlock({ section: "condition", raw, id, context });
  }

  if (key === DEVICE_KIND && isDeviceBlock(raw)) {
    return deviceBlock({ section: "condition", raw, id, context });
  }

  const fields = CLASSIC_CONDITION_FIELDS[key];
  if (fields) return placedBlock({ section: "condition", kind: key, raw, fields, id, context });

  return genericBlock({ section: "condition", key, raw, valuesKey: OPTIONS_KEY, id, context });
}

/**
 * A hand-made kind with its fields where they stand, beside the kind or under `options`. Mixed ones
 * stay as they are (HA refuses them), and so does "Ausgelöst durch" with its IDs under `options`:
 * the choice of triggers reads and writes them beside the kind (`triggerIds.ts`).
 */
function placedBlock(options: Omit<ClassicBlockOptions, "place">): DisplayBlock {
  const { raw, id, kind } = options;
  const place = placeOfFields({ raw, id });
  const isAskingForIds = kind === TRIGGER_CONDITION && place?.id !== id;

  if (!place || isAskingForIds) return unknownBlock(options);

  const block = classicBlock({ ...options, place });
  // What narrows an event trigger has no editor yet: shown, so it does not read as "every event"
  if (kind === EVENT_TRIGGER && options.section === "trigger") {
    block.chips.push(...eventChips({ values: place.values, context: options.context }));
  }
  return block;
}

/** A template where HA takes one instead of a whole condition; `path` is where the text stands. */
function templateBlock({
  template,
  raw,
  id,
  path,
  context,
}: BlockOptions & { template: string; path: string }): DisplayBlock {
  const block = classicBlock({
    section: "condition",
    kind: "template",
    raw: { ...raw, value_template: template },
    fields: ["value_template"],
    id,
    context,
  });
  const chip = block.chips[0];
  if (chip?.edit) chip.edit = { ...chip.edit, path: parsePath(path) };

  return block;
}

type Group = {
  kind: string;
  /** The key that holds the conditions; in the short form it is the kind itself. */
  listKey: string;
};

/**
 * Whether the condition only groups others: `condition: or` with its `conditions`, or one of HA's short
 * forms, `or: […]` and `condition: […]` (a list means "and"). Null for all others, also for what HA
 * takes as neither, like two short forms at once.
 */
export function groupOf(raw: Raw): Group | null {
  const { condition } = raw;

  if (typeof condition === "string") {
    return GROUP_CONDITIONS.includes(condition)
      ? { kind: condition, listKey: GROUP_LIST_KEY }
      : null;
  }
  if (GROUP_LIST_KEY in raw) return null;
  if (Array.isArray(condition)) return { kind: "and", listKey: "condition" };

  const [key, ...others] = GROUP_CONDITIONS.filter((kind) => kind in raw);
  const isShortForm = key !== undefined && others.length === 0 && condition === undefined;

  return isShortForm ? { kind: key, listKey: key } : null;
}

function groupBlock({ kind, listKey, raw, id, context }: BlockOptions & Group): DisplayBlock {
  const block = baseBlock({
    section: "condition",
    icon: CLASSIC_ICON.group ?? "",
    title: context.texts.titles[kind] ?? kind,
    id,
    raw,
  });
  const listPath = join(id, listKey);
  block.branches = [
    {
      label: "",
      blocks: conditionBlocks({ value: raw[listKey], path: listPath, context }),
      add: [addTarget({ section: "condition", path: listPath })],
    },
  ];

  return block;
}
