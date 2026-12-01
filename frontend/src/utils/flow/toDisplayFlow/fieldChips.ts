import type {
  BlockChip,
  CatalogEntry,
  CatalogField,
  ChipEdit,
  ChoiceOption,
  ConfigPath,
  ValueEditor,
} from "@/types/editor";
import { asList } from "@/utils/list";
import { asRecord } from "@/utils/record";

import { parsePath } from "../configPath";
import { isSameDuration } from "../duration";
import { formatDuration, formatOffset, formatValue } from "../formatValue";
import { classicFieldEditor, editorForSelector, isRequiredClassicField } from "../valueEditors";
import type { Context, Raw } from "./context";

/** Fields that hold a duration in classic blocks. */
const DURATION_FIELDS = new Set(["for", "delay", "timeout"]);

/** Required without a default: HA cannot run the block until the user sets it. */
const needsValue = (info: CatalogField): boolean => info.required && info.default === undefined;

type FieldValue = {
  /** How HA describes the field; undefined for one it does not know. */
  info: CatalogField | undefined;
  value: unknown;
};

/** What HA would take anyway; a duration counts in every spelling. */
function isDefault({ info, value }: FieldValue): boolean {
  if (info?.default === undefined) return false;

  const isDuration = info.selector !== null && "duration" in info.selector;
  if (isDuration && isSameDuration(info.default, value)) return true;

  return JSON.stringify(info.default) === JSON.stringify(value);
}

/** The editor of a described field, with HA's words for its options in the UI language. */
function fieldEditor({
  info,
  value,
  context,
}: FieldValue & { context: Context }): ValueEditor | null {
  const selector = info?.selector ?? null;
  const editor = editorForSelector({ selector, value });
  const behavior = selector?.automation_behavior;

  if (editor?.type !== "choice" || !behavior) return editor;

  const words = context.texts.behaviors[String(asRecord(behavior).mode)] ?? {};

  const options = editor.options.map((option): ChoiceOption => {
    const word = words[option.value];

    return word ? { ...option, label: word.label, sub: word.hint, isSubPlain: true } : option;
  });

  return { ...editor, options };
}

function fieldText({ info, value, context }: FieldValue & { context: Context }): string {
  return formatValue({
    value,
    selector: info?.selector ?? null,
    entityNames: context.names,
    texts: context.texts,
  });
}

export type FieldChipsOptions = {
  values: Raw;
  valuesPath: ConfigPath;
  entry: CatalogEntry | undefined;
  context: Context;
};

/** Set fields as "name: value"; fields still at their default are left out to keep it short. */
export function fieldChips({ values, valuesPath, entry, context }: FieldChipsOptions): BlockChip[] {
  return Object.entries(values).flatMap(([field, value]): BlockChip[] => {
    const info = entry?.fields[field];

    if (isDefault({ info, value })) return [];

    const label = info?.name ?? field;
    const text = fieldText({ info, value, context });
    const editor = fieldEditor({ info, value, context });
    const edit: ChipEdit | undefined = editor
      ? {
          path: [...valuesPath, field],
          title: label,
          editor,
          value,
          isRemovable: info?.required !== true,
        }
      : undefined;

    return [{ kind: "value", label, text, edit }];
  });
}

export type DefaultChipsOptions = FieldChipsOptions & {
  /** The block may have more than one target. */
  hasSeveralTargets: boolean;
};

/**
 * Fields at HA's default, to change in place: set to it, or required and not set, because HA takes
 * the default then. The behavior ("each", "all" …) only says something with several targets; HA's
 * editor hides it as well.
 */
export function defaultChips({
  values,
  valuesPath,
  entry,
  context,
  hasSeveralTargets,
}: DefaultChipsOptions): BlockChip[] {
  return Object.entries(entry?.fields ?? {}).flatMap(([field, info]): BlockChip[] => {
    const isSet = field in values;
    const isTaken = isSet ? isDefault({ info, value: values[field] }) : info.required;
    const isBehavior = info.selector !== null && "automation_behavior" in info.selector;

    if (info.default === undefined || !isTaken) return [];
    if (isBehavior && !hasSeveralTargets) return [];

    const value = isSet ? values[field] : info.default;
    const editor = fieldEditor({ info, value, context });
    const label = info.name ?? field;

    if (!editor) return [];

    const edit: ChipEdit = {
      path: [...valuesPath, field],
      title: label,
      editor,
      value: values[field],
      fallback: info.default,
      isRemovable: !info.required,
    };

    return [{ kind: "value", label, text: fieldText({ info, value, context }), edit }];
  });
}

export type MissingFieldsOptions = {
  values: Raw;
  valuesPath: ConfigPath;
  entry: CatalogEntry | undefined;
};

/** Required catalog fields without a default that are not set yet. */
export function missingFields({ values, valuesPath, entry }: MissingFieldsOptions): BlockChip[] {
  if (!entry) return [];

  return Object.entries(entry.fields).flatMap(([field, info]): BlockChip[] => {
    if (field in values || !needsValue(info)) return [];

    const editor = editorForSelector({ selector: info.selector, value: undefined });
    const title = info.name ?? field;

    if (!editor) return [];

    return [
      {
        kind: "value",
        text: title,
        isMissing: true,
        edit: { path: [...valuesPath, field], title, editor, value: undefined, isRemovable: false },
      },
    ];
  });
}

export type AddableFieldsOptions = {
  values: Raw;
  valuesPath: ConfigPath;
  entry: CatalogEntry | undefined;
};

/** Optional catalog fields the block does not set yet; required ones are asked for or at default. */
export function addableFields({ values, valuesPath, entry }: AddableFieldsOptions): ChipEdit[] {
  if (!entry) return [];

  return Object.entries(entry.fields).flatMap(([field, info]): ChipEdit[] => {
    if (field in values || info.required) return [];

    const editor = editorForSelector({ selector: info.selector, value: undefined });

    if (!editor) return [];

    return [
      {
        path: [...valuesPath, field],
        title: info.name ?? field,
        editor,
        value: undefined,
        isRemovable: true,
      },
    ];
  });
}

const isEmpty = (value: unknown): boolean => value === undefined || value === null || value === "";

export type MissingChipsOptions = {
  raw: Raw;
  fields: string[];
  kind: string;
  id: string;
  context: Context;
};

/** Required fields that are still empty, as chips that ask for them (e.g. in a new block). */
export function missingChips({ raw, fields, kind, id, context }: MissingChipsOptions): BlockChip[] {
  const path = parsePath(id);

  return fields
    .filter((field) => isEmpty(raw[field]))
    .flatMap((field): BlockChip[] => {
      const editor = classicFieldEditor({ field, kind, raw });
      const label = context.texts.labels[field] ?? field;

      if (!editor) return [];

      const edit: ChipEdit = {
        path: [...path, field],
        title: label,
        editor: withChoiceLabels({ editor, context }),
        value: undefined,
        isRemovable: false,
      };

      return [{ kind: "value", text: label, isMissing: true, edit }];
    });
}

type ChipTextOptions = {
  field: string;
  value: unknown;
  editor: ValueEditor | null;
  context: Context;
};

/** Choices show their label ("Sonnenuntergang"), everything else its formatted value. */
function chipText({ field, value, editor, context }: ChipTextOptions) {
  const { texts } = context;

  if (editor?.type === "choice") {
    return asList(value)
      .map((item) => texts.choices[String(item)] ?? String(item))
      .join(", ");
  }

  if (field === "offset") return formatOffset({ value, texts });
  if (DURATION_FIELDS.has(field)) return formatDuration({ value, texts });

  return formatValue({ value, selector: null, entityNames: context.names, texts });
}

export type ValueChipsOptions = {
  raw: Raw;
  fields: string[];
  kind: string;
  id: string;
  context: Context;
};

export function valueChips({ raw, fields, kind, id, context }: ValueChipsOptions): BlockChip[] {
  const path = parsePath(id);

  return fields
    .filter((field) => !isEmpty(raw[field]))
    .map((field): BlockChip => {
      const value = raw[field];
      const editor = classicFieldEditor({ field, kind, raw });
      const label = context.texts.labels[field] ?? field;
      const edit: ChipEdit | undefined = editor
        ? {
            path: [...path, field],
            title: label,
            editor: withChoiceLabels({ editor, context }),
            value,
            isRemovable: !isRequiredClassicField(field),
          }
        : undefined;

      return { kind: "value", label, text: chipText({ field, value, editor, context }), edit };
    });
}

export type AddableClassicOptions = {
  raw: Raw;
  fields: string[];
  kind: string;
  id: string;
  context: Context;
};

export function addableClassic({
  raw,
  fields,
  kind,
  id,
  context,
}: AddableClassicOptions): ChipEdit[] {
  const path = parsePath(id);

  return fields
    .filter((field) => raw[field] === undefined)
    .flatMap((field): ChipEdit[] => {
      const editor = classicFieldEditor({ field, kind, raw });

      if (!editor) return [];

      return [
        {
          path: [...path, field],
          title: context.texts.labels[field] ?? field,
          editor: withChoiceLabels({ editor, context }),
          value: undefined,
          isRemovable: true,
        },
      ];
    });
}

function withChoiceLabels({
  editor,
  context,
}: {
  editor: ValueEditor;
  context: Context;
}): ValueEditor {
  if (editor.type !== "choice") return editor;

  return {
    ...editor,
    options: editor.options.map((option) => ({
      ...option,
      label: context.texts.choices[option.value] ?? option.label,
    })),
  };
}
