import { ENTITY_ID } from "@/core/entityId";
import type { ChoiceOption, DurationKind, StateSource, ValueEditor } from "@/types/editor";
import { asList } from "@/utils/list";
import { asRecord } from "@/utils/record";

import { durationKind, splitDuration } from "./duration";
import { hiddenAttributes } from "./hiddenAttributes";

type Raw = Record<string, unknown>;

/** Choice values of classic fields; their labels come from `flow.choices` in the locale. */
export const SUN_EVENTS = ["sunrise", "sunset"];
export const HA_EVENTS = ["start", "shutdown"];
export const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
export const ZONE_EVENTS = ["enter", "leave"];
export const CALENDAR_EVENTS = ["start", "end"];
export const NOTIFICATION_UPDATES = ["added", "removed", "current", "updated"];

/**
 * What HA's selector "automation_behavior" offers, by its mode: when a block with several targets
 * triggers or is met. Their words come from `flow.behavior` in the locale.
 */
export const BEHAVIORS: Record<string, string[]> = {
  trigger: ["each", "first", "all"],
  condition: ["any", "all"],
};

/** Fields a classic block cannot do without; all others can be removed and added. */
const REQUIRED_CLASSIC_FIELDS = new Set([
  "at",
  "event",
  "event_type",
  "state",
  "zone",
  "id",
  "delay",
  "wait_template",
  "count",
  "for_each",
  "stop",
  "set_conversation_response",
  "tag_id",
  "command",
  "source",
]);

/** Optional fields of classic blocks that can be added when missing, by section and kind. */
export const ADDABLE_CLASSIC_FIELDS: Record<"trigger" | "condition", Record<string, string[]>> = {
  trigger: {
    state: ["attribute", "from", "to", "for"],
    numeric_state: ["attribute", "above", "below", "value_template", "for"],
    time: ["weekday"],
    time_pattern: ["hours", "minutes", "seconds"],
    sun: ["offset"],
    template: ["for"],
    persistent_notification: ["notification_id", "update_type"],
  },
  condition: {
    state: ["attribute", "for"],
    numeric_state: ["attribute", "above", "below", "value_template"],
    time: ["after", "before", "weekday"],
    sun: ["after", "after_offset", "before", "before_offset"],
  },
};

/** Entities whose state a numeric limit can come from instead of a fixed number. */
const NUMBER_SOURCE_DOMAINS = ["sensor", "input_number", "number"];
/** Where a time of day can come from instead of a clock; of the sensors only timestamps. */
const TRIGGER_TIME_DOMAINS = ["input_datetime", "sensor"];
const CONDITION_TIME_DOMAINS = ["input_datetime", "time", "sensor"];
/** Durations that may be before or after. */
export const OFFSET_FIELDS = new Set(["offset", "after_offset", "before_offset"]);
/** Durations that are a length. */
export const DURATION_FIELDS = new Set(["for", "timeout", "delay"]);
/** Durations HA's editor has a field for milliseconds for. */
const FINE_DURATION_FIELDS = new Set(["timeout", "delay"]);
const TEMPLATE_FIELDS = new Set(["value_template", "wait_template", "set_conversation_response"]);
const BOOLEAN_FIELDS = new Set(["continue_on_timeout", "error"]);
const TEXT_FIELDS = new Set([
  "hours",
  "minutes",
  "seconds",
  "stop",
  "response_variable",
  "notification_id",
  "source",
]);
const STATE_FIELDS = new Set(["from", "to", "not_from", "not_to", "state"]);
/** A limit written as text, "30" or "1.5"; looks like an entity ID otherwise. */
export const NUMBER_TEXT = /^[+-]?\d+(?:\.\d+)?$/;
/** "07:30" or "07:30:00". */
const TIME_PATTERN = /^\d{1,2}:\d{2}(:\d{2})?$/;
/** "2026-12-24". */
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
/** The selectors whose editor can show a list. */
const LIST_SELECTORS = new Set(["entity", "area", "select", "state"]);
const LINE_BREAK = /[\r\n]/;
/** Blocks of humidifiers name the list of the modes where they mean the mode. */
const VALUE_OF_LIST: Record<string, string> = { available_modes: "mode" };
const TEMPLATE_START = "{{";
const TEMPLATE_BLOCK_START = "{%";

const asNumber = (value: unknown): number | undefined =>
  typeof value === "number" ? value : undefined;

const isListOrObject = (value: unknown): boolean => typeof value === "object" && value !== null;

/** "sensor.x"; not a number written as text. */
export function isEntityId(value: unknown): value is string {
  return typeof value === "string" && ENTITY_ID.test(value) && !NUMBER_TEXT.test(value);
}

/** A Jinja template like "{{ states('sensor.x') }}"; edited as text, never as its value. */
export function isTemplate(value: unknown): boolean {
  return (
    typeof value === "string" &&
    (value.includes(TEMPLATE_START) || value.includes(TEMPLATE_BLOCK_START))
  );
}

const stringsOf = (value: unknown): string[] =>
  asList(value).filter((item): item is string => typeof item === "string");

/** The entity IDs of an `entity_id` value (string, list, or missing). */
export function entityIdsOf(value: unknown): string[] {
  return stringsOf(value);
}

/**
 * The domains an HA entity filter allows, e.g. `{ domain: ["light", "switch"] }` or a list of
 * such filters (selectors and catalog targets use both forms).
 */
export function domainsOf(filter: unknown): string[] {
  const domains = asList(filter).flatMap((item) => asList(asRecord(item).domain));

  return [...new Set(domains.filter((domain): domain is string => typeof domain === "string"))];
}

/** What the fields of a block that take a state are about. */
export type BlockStates = {
  of: StateSource;
  /** Anything else than what the entities say they can be would fail (an action). */
  isOwnOnly: boolean;
};

const NO_BLOCK_STATES: BlockStates = { of: { entityIds: [] }, isOwnOnly: false };

export type EditorForSelectorOptions = {
  /** e.g. `{ number: { min: 0, max: 100, unit_of_measurement: "%" } }`. */
  selector: Record<string, unknown> | null;
  /** The current value; a template always gets the template editor. */
  value: unknown;
  states?: BlockStates;
};

/**
 * Chooses the editor for a field HA describes with a selector.
 *
 * @returns null when the value cannot be edited as a chip (objects, lists of objects, …).
 */
export function editorForSelector({
  selector,
  value,
  states = NO_BLOCK_STATES,
}: EditorForSelectorOptions): ValueEditor | null {
  if (isTemplate(value)) return { type: "template" };

  const type = selector ? Object.keys(selector)[0] : undefined;
  if (!canShow({ type, value })) return null;

  const options = asRecord(type ? selector?.[type] : undefined);
  const isMultiple = options.multiple === true || Array.isArray(value);

  switch (type) {
    case "entity":
      return {
        type: "entity",
        domains: [...domainsOf(options.filter), ...domainsOf(options)],
        isMultiple,
      };
    case "area":
      return { type: "area", isMultiple };
    case "number":
      return numberEditor({ options, value });
    case "color_temp":
      return numberEditor({
        options: { ...options, unit_of_measurement: options.unit === "kelvin" ? "K" : "mired" },
        value,
      });
    case "boolean":
      return { type: "boolean" };
    case "select":
      return {
        type: "choice",
        options: selectOptions({ options: options.options, value }),
        isMultiple,
      };
    case "automation_behavior":
      return {
        type: "choice",
        options: selectOptions({ options: BEHAVIORS[String(options.mode)], value }),
        isMultiple: false,
      };
    case "duration":
      return durationEditor({ value, kind: durationKind(options) });
    case "time":
      return pickerOrText({ value, pattern: TIME_PATTERN, picker: { type: "time" } });
    case "date":
      return pickerOrText({ value, pattern: DATE_PATTERN, picker: { type: "date" } });
    case "text":
      return { type: "text", isMultiline: options.multiline === true };
    case "template":
      return { type: "template" };
    case "icon":
      return { type: "text", isMultiline: false };
    case "state":
      return stateFieldEditor({ options, isMultiple, states });
    default:
      return editorForValue(value);
  }
}

/**
 * Whether the editor of a selector can show the value. A text field would show a list as empty and
 * replace all of it with what is typed; such a value is only shown.
 */
function canShow({ type, value }: { type: string | undefined; value: unknown }): boolean {
  if (!isListOrObject(value)) return true;
  if (!Array.isArray(value)) return type === "duration";

  return LIST_SELECTORS.has(type ?? "") && !value.some(isListOrObject);
}

type PickerOrTextOptions = {
  value: unknown;
  /** What the picker can show. */
  pattern: RegExp;
  picker: ValueEditor;
};

/** The picker when it can show the value (or none is set yet), otherwise a text field. */
function pickerOrText({ value, pattern, picker }: PickerOrTextOptions): ValueEditor {
  const canPick = value === undefined || (typeof value === "string" && pattern.test(value));

  return canPick ? picker : { type: "text", isMultiline: false };
}

/** States of the block's entities (or of those HA names), or the values of an attribute of theirs. */
function stateFieldEditor({
  options,
  isMultiple,
  states,
}: {
  options: Raw;
  isMultiple: boolean;
  states: BlockStates;
}): ValueEditor {
  const { attribute } = options;
  const named = entityIdsOf(options.entity_id);
  const stateOf: StateSource = {
    ...states.of,
    ...(named.length > 0 ? { entityIds: named } : {}),
    ...(typeof attribute === "string" ? { attribute: VALUE_OF_LIST[attribute] ?? attribute } : {}),
  };

  return {
    type: "values",
    stateOf,
    hiddenStates: stringsOf(options.hide_states),
    isOwnOnly: states.isOwnOnly,
    isSingle: !isMultiple,
  };
}

/** Without a selector the value itself decides: numbers, yes/no and text can be edited. */
export function editorForValue(value: unknown): ValueEditor | null {
  if (isTemplate(value)) return { type: "template" };
  if (typeof value === "number") return { type: "number" };
  if (typeof value === "boolean") return { type: "boolean" };
  if (typeof value === "string" || value === undefined) {
    return { type: "text", isMultiline: false };
  }

  return null;
}

export type ClassicFieldEditorOptions = {
  field: string;
  /** The block kind, e.g. "sun"; decides between same-named fields like `event`. */
  kind: string;
  /** The whole block, so state fields can suggest the states of its entities. */
  raw: Raw;
  /** Entity ID → name, for values that may be entities among others (a helper among times). */
  names?: Record<string, string>;
  /** The IDs of the automation's triggers. */
  triggerIds?: string[];
  /** Tag ID → name. */
  tags?: Record<string, string>;
};

/**
 * The editor of a field of a classic block (state trigger, delay, time condition, …).
 *
 * @returns null when the value cannot be edited as a chip: an object, or a list where one is usual.
 */
export function classicFieldEditor({
  field,
  kind,
  raw,
  names = {},
  triggerIds = [],
  tags = {},
}: ClassicFieldEditorOptions): ValueEditor | null {
  const value = raw[field];

  // Braces in a sentence are a list of words, no template
  if (field === "command") return sentencesEditor(value);
  if (isTemplate(value) || TEMPLATE_FIELDS.has(field)) return { type: "template" };
  if (OFFSET_FIELDS.has(field)) {
    return durationEditor({ value, kind: { sign: "offset", ...daysOf(kind) } });
  }
  if (DURATION_FIELDS.has(field)) {
    return durationEditor({ value, kind: { hasMilliseconds: FINE_DURATION_FIELDS.has(field) } });
  }
  if (asList(value).some(isListOrObject)) return null;

  // One value or several
  if (STATE_FIELDS.has(field)) return statesEditor({ field, raw });
  if (field === "id") return { type: "values", suggestions: triggerIds };
  if (field === "tag_id") return { type: "values", suggestions: Object.keys(tags), names: tags };
  if (field === "event_type") return textsEditor(value);
  // Only a list of texts and numbers, one below the other; a number stays one (listValue), the list a
  // list. Anything else there (yes or no, a single value) rows would write back as a list: only shown
  if (field === "for_each") return isTextsAndNumbers(value) ? textsEditor(value) : null;
  if (field === "at") return timesEditor({ value, names });
  if (field === "zone") return zoneEditor(raw);
  if (field === "weekday") return choiceEditor({ values: WEEKDAYS, isMultiple: true });
  if (field === "update_type") {
    return choiceEditor({ values: NOTIFICATION_UPDATES, isMultiple: true });
  }

  // The others hold one
  if (Array.isArray(value)) return null;
  if (field === "attribute") return attributeEditor({ kind, raw });

  return singleFieldEditor({ field, kind, value });
}

function singleFieldEditor({
  field,
  kind,
  value,
}: {
  field: string;
  kind: string;
  value: unknown;
}): ValueEditor | null {
  if (field === "above" || field === "below") {
    return isEntityId(value) ? NUMBER_SOURCE : numberEditor({ options: {}, value });
  }

  if (kind === "sun" && (field === "event" || field === "after" || field === "before")) {
    return choiceEditor({ values: SUN_EVENTS, isMultiple: false });
  }

  const events = field === "event" ? TRIGGER_EVENTS[kind] : undefined;
  if (events) return choiceEditor({ values: events, isMultiple: false });

  if (field === "after" || field === "before") {
    if (isEntityId(value)) return timeSource(CONDITION_TIME_DOMAINS);

    return value === undefined || isTime(value) ? { type: "time" } : null;
  }

  if (BOOLEAN_FIELDS.has(field)) return { type: "boolean" };
  if (field === "count") return numberEditor({ options: { min: 1 }, value });
  if (field === "event" || TEXT_FIELDS.has(field)) return { type: "text", isMultiline: false };

  return null;
}

/** The events of these triggers are fixed; everywhere else an event is a name to type. */
const TRIGGER_EVENTS: Record<string, string[]> = {
  homeassistant: HA_EVENTS,
  zone: ZONE_EVENTS,
  geo_location: ZONE_EVENTS,
  calendar: CALENDAR_EVENTS,
};

/** Durations HA's editor has a field for days for: how far from an appointment. */
export const daysOf = (kind: string): { hasDays?: boolean } =>
  kind === "calendar" ? { hasDays: true } : {};

/** A condition takes several zones, a trigger exactly one. */
function zoneEditor(raw: Raw): ValueEditor {
  const isMultiple = raw.condition !== undefined || Array.isArray(raw.zone);

  return { type: "entity", domains: ["zone"], isMultiple };
}

/** One sentence for Assist or several, each in a row. */
function sentencesEditor(value: unknown): ValueEditor | null {
  if (asList(value).some(isListOrObject)) return null;

  const editor = textsEditor(value);

  return editor?.type === "rows" ? { ...editor, isSentence: true } : editor;
}

const NUMBER_SOURCE: ValueEditor = {
  type: "entity",
  domains: NUMBER_SOURCE_DOMAINS,
  isMultiple: false,
};

const timeSource = (domains: string[]): ValueEditor => ({
  type: "entity",
  domains,
  isMultiple: false,
  deviceClasses: { sensor: "timestamp" },
});

const isTime = (value: unknown): boolean => typeof value === "string" && TIME_PATTERN.test(value);

/** States are one or several; "any state" only where HA has it: to and from, not of an attribute. */
function statesEditor({ field, raw }: { field: string; raw: Raw }): ValueEditor {
  const { attribute } = raw;
  const entityIds = entityIdsOf(raw.entity_id);
  const isAttribute = typeof attribute === "string";
  const stateOf: StateSource = isAttribute ? { entityIds, attribute } : { entityIds };
  const hasAny = (field === "from" || field === "to") && attribute === undefined;

  return { type: "values", stateOf, ...(hasAny ? { hasAny } : {}) };
}

/** One of the attributes the block's entities have. */
function attributeEditor({ kind, raw }: { kind: string; raw: Raw }): ValueEditor {
  const isCondition = raw.condition !== undefined;
  const hidden = hiddenAttributes({ kind, isCondition });

  return {
    type: "values",
    attributeOf: { entityIds: entityIdsOf(raw.entity_id), hidden },
    isSingle: true,
  };
}

/** One time or several, helpers among them by name; a single helper is picked, not typed. */
function timesEditor({
  value,
  names,
}: {
  value: unknown;
  names: Record<string, string>;
}): ValueEditor | null {
  if (isEntityId(value)) return timeSource(TRIGGER_TIME_DOMAINS);

  const values = asList(value);
  const isKnown = values.every((item) => isTime(item) || isEntityId(item));
  const helpers = values.filter(isEntityId).map((item) => [item, names[item] ?? item]);

  return isKnown ? { type: "rows", input: "time", names: Object.fromEntries(helpers) } : null;
}

/** A list that holds texts and numbers only, nothing else (no yes or no, no lists, no objects). */
function isTextsAndNumbers(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    value.every((item) => typeof item === "string" || typeof item === "number")
  );
}

/** One text or several, each in a row; a row would drop line breaks. */
function textsEditor(value: unknown): ValueEditor | null {
  const hasBreak = asList(value).some((item) => typeof item === "string" && LINE_BREAK.test(item));

  if (!hasBreak) return { type: "rows", input: "text", names: {} };

  return Array.isArray(value) ? null : { type: "text", isMultiline: false };
}

/** How far a trigger is from the time of its helper; HA's editor has text for it, so a new one is. */
export function timeOffsetEditor(value: unknown): ValueEditor | null {
  if (isTemplate(value)) return { type: "template" };

  return durationEditor({ value, kind: { sign: "offset", isText: true } });
}

type ClassicSource = { key: string; editor: ValueEditor };

/**
 * The two ways HA has to give some values: fixed, or the state of an entity. Null for all others.
 */
export function classicSourceEditor({
  field,
  kind,
}: {
  field: string;
  kind: string;
}): [ClassicSource, ClassicSource] | null {
  if (field === "above" || field === "below") {
    return [
      { key: "number", editor: { type: "number" } },
      { key: "entity", editor: NUMBER_SOURCE },
    ];
  }

  if (kind !== "time") return null;
  if (field === "at") {
    return [
      { key: "time", editor: { type: "rows", input: "time", names: {} } },
      { key: "timeEntity", editor: timeSource(TRIGGER_TIME_DOMAINS) },
    ];
  }
  if (field === "after" || field === "before") {
    return [
      { key: "time", editor: { type: "time" } },
      { key: "timeEntity", editor: timeSource(CONDITION_TIME_DOMAINS) },
    ];
  }

  return null;
}

/** Which of the two ways the value uses; null for a template, which is neither. */
export function classicVariantOf({
  field,
  kind,
  value,
}: {
  field: string;
  kind: string;
  value: unknown;
}): string | null {
  const [fixed, source] = classicSourceEditor({ field, kind }) ?? [];
  if (!fixed || !source || isTemplate(value)) return null;

  return isEntityId(value) ? source.key : fixed.key;
}

/** A template is all of a template trigger, but only an extra of a limit. */
export function isRequiredClassicField({ field, kind }: { field: string; kind: string }): boolean {
  if (field === "value_template") return kind === "template";

  return REQUIRED_CLASSIC_FIELDS.has(field);
}

/**
 * Hours, minutes and seconds when they can hold the value exactly, with milliseconds when it has
 * some. Others (finer ones, a negative one where none is expected) are edited as the text they are, or
 * not at all when they are no text.
 */
function durationEditor({
  value,
  kind,
}: {
  value: unknown;
  kind: DurationKind;
}): ValueEditor | null {
  const { hasMilliseconds, ...rest } = kind;
  const parts = splitDuration({ value, hasDays: kind.hasDays });
  const canShowSign = kind.sign !== undefined || parts?.isNegative === false;

  if (parts !== null && canShowSign) {
    const isFine = hasMilliseconds === true || parts.milliseconds > 0;

    return { type: "duration", ...rest, ...(isFine ? { hasMilliseconds: true } : {}) };
  }
  if (typeof value === "string") return { type: "text", isMultiline: false };

  return null;
}

/** Choice options whose labels the caller fills from the locale (`flow.choices`). */
function choiceEditor({
  values,
  isMultiple,
}: {
  values: string[];
  isMultiple: boolean;
}): ValueEditor {
  return { type: "choice", options: values.map((value) => ({ value, label: value })), isMultiple };
}

function numberEditor({ options, value }: { options: Raw; value: unknown }): ValueEditor {
  // A number field may hold an entity ID or text in old configs; then it is edited as text.
  if (value !== undefined && typeof value !== "number") return { type: "text", isMultiline: false };

  const unit = options.unit_of_measurement;

  return {
    type: "number",
    min: asNumber(options.min),
    max: asNumber(options.max),
    step: asNumber(options.step),
    unit: typeof unit === "string" ? unit : undefined,
  };
}

/** HA select options are strings or `{ value, label }`; the current value is always offered. */
function selectOptions({ options, value }: { options: unknown; value: unknown }): ChoiceOption[] {
  const list = asList(options).map((option): ChoiceOption => {
    if (typeof option === "string") return { value: option, label: option };

    const record = asRecord(option);
    const optionValue = String(record.value ?? "");

    return { value: optionValue, label: String(record.label ?? optionValue) };
  });
  const current = entityIdsOf(value).filter((item) => !list.some((o) => o.value === item));

  return [...list, ...current.map((item) => ({ value: item, label: item }))];
}
