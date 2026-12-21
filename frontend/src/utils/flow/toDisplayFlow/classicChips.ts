import type { BlockChip, ChipEdit, ConfigPath, EditVariant, ValueEditor } from "@/types/editor";
import { asList } from "@/utils/list";
import { asRecord, isRecord } from "@/utils/record";

import { parsePath } from "../configPath";
import { isSameDuration } from "../duration";
import {
  formatDuration,
  formatEntities,
  formatOffset,
  formatReadable,
  formatValue,
} from "../formatValue";
import {
  classicFieldEditor,
  classicSourceEditor,
  classicVariantOf,
  daysOf,
  DURATION_FIELDS,
  isEntityId,
  isRequiredClassicField,
  OFFSET_FIELDS,
  timeOffsetEditor,
} from "../valueEditors";
import type { Context, Raw } from "./context";
import { attributeNameText, statesText } from "./stateTexts";

/**
 * The fields of hand-made blocks (a state trigger, a delay, a time condition …) as chips. HA does not
 * describe them, so which there are, what they mean and what HA takes without them is written here.
 */

/** HA takes these for fields that are not set. */
const CLASSIC_DEFAULTS: Record<string, Record<string, unknown>> = {
  wait: { continue_on_timeout: true },
  stop: { error: false },
  calendar: { offset: 0 },
};

/**
 * Fields whose default is left out when chosen, not written: older HA (2025.8) refuses `error: false`
 * next to a response variable. What is written already stays as it is until it is changed.
 */
const LEFT_OUT_AT_DEFAULT: Record<string, Set<string>> = {
  stop: new Set(["error"]),
};

/** HA takes these, too, but they are half of what the block says, so they are always in the sentence. */
const ASSUMED: Record<string, Record<string, unknown>> = {
  zone: { event: "enter" },
  geo_location: { event: "enter" },
  calendar: { event: "start" },
};

/** Fields HA takes only one of: what a state is, and what it is not. */
export const OPPOSITE: Record<string, string> = {
  from: "not_from",
  to: "not_to",
  not_from: "from",
  not_to: "to",
};
const NEGATED_PREFIX = "not_";
/** Fields where `null` is a value: HA's "any state", and a response that is cleared. */
export const NULL_FIELDS = new Set(["from", "to", "set_conversation_response"]);

export type ClassicFields = {
  raw: Raw;
  fields: string[];
  kind: string;
  id: string;
  context: Context;
};

type ClassicField = Omit<ClassicFields, "fields"> & { field: string };

function isEmpty({ raw, field }: { raw: Raw; field: string }): boolean {
  const value = raw[field];
  if (value === null) return !NULL_FIELDS.has(field);

  return value === undefined || value === "";
}

// ---- what there is -----------------------------------------------------------------------

/** The set fields; those at HA's default stand apart (`classicDefaults`). */
export function valueChips({ raw, fields, kind, id, context }: ClassicFields): BlockChip[] {
  const isShown = (field: string): boolean => {
    const isSet = !isEmpty({ raw, field }) && !isAtDefault({ raw, field, kind });

    return isSet || assumedOf({ raw, field, kind }) !== undefined;
  };

  return fields.filter(isShown).flatMap((field): BlockChip[] => {
    const isHelperWithOffset = field === "at" && isRecord(raw.at) && isEntityId(raw.at.entity_id);
    if (isHelperWithOffset) return helperTimeChips({ raw, kind, id, context });

    const edit = classicEdit({ raw, field, kind, id, context });
    const fallback = assumedOf({ raw, field, kind });
    const value = fallback ?? raw[field];
    const text = chipText({ field, kind, value, editor: edit?.editor ?? null, context });
    const own = fallback === undefined ? {} : { fallback, isRemovable: false };

    return [
      {
        kind: "value",
        label: labelOf({ field, kind, context }),
        text,
        edit: edit ? { ...edit, ...own } : undefined,
      },
    ];
  });
}

/** What HA takes for a field that is not set, where the sentence says so. */
function assumedOf({ raw, field, kind }: { raw: Raw; field: string; kind: string }): unknown {
  return raw[field] === undefined ? ASSUMED[kind]?.[field] : undefined;
}

/** Required fields that are still empty, as chips that ask for them (e.g. in a new block). */
export function missingChips({ raw, fields, kind, id, context }: ClassicFields): BlockChip[] {
  return fields
    .filter((field) => isEmpty({ raw, field }))
    .flatMap((field): BlockChip[] => {
      const edit = classicEdit({ raw, field, kind, id, context });
      const text = labelOf({ field, kind, context });

      if (!edit) return [];

      return [
        {
          kind: "value",
          text,
          isMissing: true,
          edit: { ...edit, value: undefined, isRemovable: false },
        },
      ];
    });
}

/** Optional fields that are not set, and can be in this block as it is. */
export function addableClassic({ raw, fields, kind, id, context }: ClassicFields): ChipEdit[] {
  const edits = fields
    .filter((field) => isUnset({ raw, field }) && canAdd({ raw, field, kind }))
    .map((field) => classicEdit({ raw, field, kind, id, context }))
    .filter((edit) => edit !== null)
    .map((edit): ChipEdit => ({ ...edit, isRemovable: true }));

  return kind === "time" ? [...edits, ...addableOffset({ raw, id, context })] : edits;
}

/** Not set; HA's editor leaves an empty ID of a notification, which says nothing either. */
const isUnset = ({ raw, field }: { raw: Raw; field: string }): boolean =>
  raw[field] === undefined || (field === "notification_id" && raw[field] === "");

/** Fields at HA's default, each editable in place (`DisplayBlock.defaults`). */
export function classicDefaults({ raw, fields, kind, id, context }: ClassicFields): BlockChip[] {
  return fields
    .filter((field) => isAtDefault({ raw, field, kind }) && isDefaultOffered({ raw, kind }))
    .flatMap((field): BlockChip[] => {
      const edit = classicEdit({ raw, field, kind, id, context });
      const fallback = CLASSIC_DEFAULTS[kind]?.[field];

      if (!edit) return [];

      const text = chipText({ field, kind, value: fallback, editor: edit.editor, context });

      return [
        {
          kind: "value",
          label: edit.title,
          text,
          edit: { ...edit, fallback, isRemovable: false },
        },
      ];
    });
}

/** Set to what HA takes anyway, or not set. */
function isAtDefault({ raw, field, kind }: { raw: Raw; field: string; kind: string }): boolean {
  const fallback = CLASSIC_DEFAULTS[kind]?.[field];
  const value = raw[field] === undefined ? fallback : raw[field];

  if (fallback === undefined) return false;

  return OFFSET_FIELDS.has(field) ? isSameDuration(value, fallback) : value === fallback;
}

/**
 * Whether changing the default would do anything: without a timeout a wait has no end to go on from,
 * and HA refuses an error together with a response.
 */
function isDefaultOffered({ raw, kind }: { raw: Raw; kind: string }): boolean {
  return kind === "wait" ? raw.timeout !== undefined : raw.response_variable === undefined;
}

/** Whether HA takes the field in this block, next to what is there already. */
function canAdd({ raw, field, kind }: { raw: Raw; field: string; kind: string }): boolean {
  const opposite = OPPOSITE[field];

  if (opposite) return raw[opposite] === undefined;
  if (field === "after_offset") return raw.after !== undefined;
  if (field === "before_offset") return raw.before !== undefined;
  if (field === "response_variable") return raw.error !== true;
  // A state condition measures the state's age, an attribute has none
  if (field === "for" && kind === "state" && raw.condition === "state") {
    return raw.attribute === undefined;
  }

  return true;
}

// ---- one field ---------------------------------------------------------------------------

type LabelOptions = { field: string; kind: string; context: Context };

/** Some fields are called differently in one kind of block (an appointment is no event). */
function labelOf({ field, kind, context }: LabelOptions): string {
  const { labels } = context.texts;
  if (field === "device_id") return labels.device ?? field;

  return labels[`${kind}_${field}`] ?? labels[field] ?? field;
}

/** Some choices, too: the start of an appointment is not the start of Home Assistant. */
function choiceOf({
  value,
  kind,
  context,
}: {
  value: string;
  kind: string;
  context: Context;
}): string | undefined {
  const { choices } = context.texts;

  return choices[`${kind}_${value}`] ?? choices[value];
}

/** What clicking a classic field edits; null when a chip cannot edit it. */
function classicEdit({ raw, field, kind, id, context }: ClassicField): ChipEdit | null {
  const { names, triggerIds, targetNames } = context;
  const { tags } = targetNames;
  const editor = classicFieldEditor({ field, kind, raw, names, triggerIds, tags });

  if (!editor) return null;

  const path = [...parsePath(id), field];
  const fallback = CLASSIC_DEFAULTS[kind]?.[field];
  const leaveOut = LEFT_OUT_AT_DEFAULT[kind]?.has(field)
    ? { wrap: (value: unknown) => (value === fallback ? undefined : value) }
    : {};

  return {
    path,
    title: labelOf({ field, kind, context }),
    editor: withChoiceLabels({ editor, kind, context }),
    value: raw[field],
    isRemovable: !isRequiredClassicField({ field, kind }),
    ...lastLimit({ raw, field, kind }),
    ...leaveOut,
    ...variantsOf({ raw, field, kind, path, editor, context }),
  };
}

/** The two limits of a numeric state: HA refuses one without either (lab 2025.8.0 and 2026.12.2). */
const LIMITS: Record<string, string> = { above: "below", below: "above" };
const NUMERIC_STATE = "numeric_state";

/** "Entfernen" stays grey on the last limit of a numeric state, with the reason (R36-6). */
function lastLimit({
  raw,
  field,
  kind,
}: Pick<ClassicField, "raw" | "field" | "kind">): Pick<ChipEdit, "keepReason"> {
  const other = LIMITS[field];
  const isLast = kind === NUMERIC_STATE && other !== undefined && raw[other] === undefined;
  return isLast ? { keepReason: "lastLimit" } : {};
}

type VariantsOptions = Omit<ClassicField, "id"> & { path: ConfigPath; editor: ValueEditor };

/** The ways HA has to give this value, when there are several. */
function variantsOf({
  raw,
  field,
  kind,
  path,
  editor,
  context,
}: VariantsOptions): Pick<ChipEdit, "variant" | "variants"> {
  const opposite = OPPOSITE[field];
  if (opposite && editor.type === "values") {
    return stateVariants({ raw, field, kind, path, context });
  }

  const pair = classicSourceEditor({ field, kind });
  const variant = classicVariantOf({ field, kind, value: raw[field] });
  if (!pair || !variant) return {};

  return {
    variant,
    variants: pair.map((source): EditVariant => ({
      key: source.key,
      label: context.texts.variants[source.key] ?? source.key,
      // The current one keeps the editor its value needs
      editor: source.key === variant ? editor : source.editor,
      path,
    })),
  };
}

/** "zu" and "nicht zu" are two fields in HA, and one choice in the editor. */
function stateVariants({
  raw,
  field,
  kind,
  path,
  context,
}: Omit<VariantsOptions, "editor">): Pick<ChipEdit, "variant" | "variants"> {
  const isNegated = field.startsWith(NEGATED_PREFIX);
  const positive = isNegated ? (OPPOSITE[field] ?? field) : field;
  const negated = isNegated ? field : (OPPOSITE[field] ?? field);
  const of = (key: "is" | "isNot", name: string): EditVariant[] => {
    const editor = classicFieldEditor({ field: name, kind, raw: { ...raw, [name]: undefined } });

    return editor
      ? [
          {
            key,
            label: context.texts.variants[key] ?? key,
            editor,
            path: [...path.slice(0, -1), name],
          },
        ]
      : [];
  };

  return {
    variant: isNegated ? "isNot" : "is",
    variants: [...of("is", positive), ...of("isNot", negated)],
  };
}

type ChipTextOptions = {
  field: string;
  kind: string;
  value: unknown;
  editor: ValueEditor | null;
  context: Context;
};

/** States and attributes show in HA's words, choices by label, entities by name, the rest as it is. */
function chipText({ field, kind, value, editor, context }: ChipTextOptions): string {
  const { texts, names } = context;

  if (value === null && field === "set_conversation_response") {
    return texts.labels.no_response ?? "";
  }
  if (value === null) return texts.anyState;

  const words =
    statesText({ value, editor, context }) ?? attributeNameText({ value, editor, context });
  if (words !== null) return words;

  if (editor?.type === "choice") {
    return asList(value)
      .map((item) => choiceOf({ value: String(item), kind, context }) ?? String(item))
      .join(", ");
  }

  // IDs with names, e.g. tags
  if (editor?.type === "values" && editor.names) {
    const { names: known } = editor;

    return asList(value)
      .map((item) => known[String(item)] ?? String(item))
      .join(", ");
  }

  const isEntity = editor?.type === "entity";
  const isTimes = editor?.type === "rows" && editor.input === "time";
  if (isEntity || isTimes) return formatEntities({ value, entityNames: names });
  if (OFFSET_FIELDS.has(field)) return formatOffset({ value, ...daysOf(kind), texts });
  if (DURATION_FIELDS.has(field)) return formatDuration({ value, texts });
  // What cannot be changed here is still no raw text
  if (!editor && typeof value === "object") return formatReadable({ value, texts });

  return formatValue({ value, selector: null, entityNames: names, texts });
}

function withChoiceLabels({
  editor,
  kind,
  context,
}: {
  editor: ValueEditor;
  kind: string;
  context: Context;
}): ValueEditor {
  if (editor.type !== "choice") return editor;

  return {
    ...editor,
    options: editor.options.map((option) => ({
      ...option,
      label: choiceOf({ value: option.value, kind, context }) ?? option.label,
    })),
  };
}

// ---- the time of a helper, with an offset ------------------------------------------------

/** `at: { entity_id, offset }` is two values: which helper, and how far from its time. */
function helperTimeChips({ raw, kind, id, context }: Omit<ClassicField, "field">): BlockChip[] {
  const at = asRecord(raw.at);
  const atPath = [...parsePath(id), "at"];
  const title = labelOf({ field: "at", kind, context });
  // The same as for a helper without an offset; a fixed time replaces the whole object
  const helper = classicEdit({ raw: { ...raw, at: at.entity_id }, field: "at", kind, id, context });
  const entityPath = [...atPath, "entity_id"];
  const variants = helper?.variants?.map((variant) =>
    variant.key === helper.variant ? { ...variant, path: entityPath } : variant,
  );
  const text = formatEntities({ value: at.entity_id, entityNames: context.names });
  const entityChip: BlockChip = {
    kind: "value",
    label: title,
    text,
    edit: helper
      ? { ...helper, path: entityPath, value: at.entity_id, isRemovable: false, variants }
      : undefined,
  };

  if (at.offset === undefined) return [entityChip];

  const offset = offsetEdit({ value: at.offset, context });
  const offsetChip: BlockChip = {
    kind: "value",
    label: labelOf({ field: "offset", kind, context }),
    text: formatOffset({ value: at.offset, texts: context.texts }),
    edit: offset
      ? { ...offset, path: atPath, wrap: (value) => withOffset({ at, value }) }
      : undefined,
  };

  return [entityChip, offsetChip];
}

/** A helper's time can have an offset; the plain ID then becomes an object with both. */
function addableOffset({
  raw,
  id,
  context,
}: {
  raw: Raw;
  id: string;
  context: Context;
}): ChipEdit[] {
  const { at } = raw;
  const path = [...parsePath(id), "at"];
  const edit = offsetEdit({ value: undefined, context });

  if (!edit) return [];
  if (isEntityId(at)) {
    return [{ ...edit, path, wrap: (value) => withOffset({ at: { entity_id: at }, value }) }];
  }
  if (isRecord(at) && isEntityId(at.entity_id) && at.offset === undefined) {
    return [{ ...edit, path, wrap: (value) => withOffset({ at, value }) }];
  }

  return [];
}

/** The helper with this offset; without one just its ID, as HA's editor writes it. */
function withOffset({ at, value }: { at: Raw; value: unknown }): unknown {
  const { offset: _before, ...rest } = at;
  const isPlain = Object.keys(rest).length === 1;

  if (value !== undefined) return { ...at, offset: value };

  return isPlain ? at.entity_id : rest;
}

function offsetEdit({
  value,
  context,
}: {
  value: unknown;
  context: Context;
}): Omit<ChipEdit, "path"> | null {
  const editor = timeOffsetEditor(value);

  if (!editor) return null;

  const title = labelOf({ field: "offset", kind: "time", context });

  return { title, editor, value, isRemovable: true };
}
