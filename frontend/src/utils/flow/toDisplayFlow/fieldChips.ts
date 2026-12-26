import type {
  BlockChip,
  CatalogEntry,
  CatalogField,
  ChipEdit,
  ChoiceOption,
  ConfigPath,
  ValueEditor,
} from "@/types/editor";
import { asRecord } from "@/utils/record";

import { isSameDuration } from "../duration";
import { formatValue } from "../formatValue";
import { isThresholdField, thresholdText } from "../threshold";
import { editorForSelector, type BlockStates } from "../valueEditors";
import type { Context, Raw } from "./context";
import { statesText } from "./stateTexts";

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

type EditorOptions = FieldValue & { states: BlockStates };

/** The editor for the field's selector; none for a threshold, which is only shown (0.17.0, G7). */
function editorOf({ info, value, states }: EditorOptions): ValueEditor | null {
  if (isThresholdField(info)) return null;

  return editorForSelector({ selector: info?.selector ?? null, value, states });
}

/** The chip says so, and the block says where the field is set. */
const lockOf = (info: CatalogField | undefined): Pick<BlockChip, "lock"> =>
  isThresholdField(info) ? { lock: "threshold" } : {};

/** The editor of a described field, with HA's words for its options in the UI language. */
function fieldEditor({
  info,
  value,
  states,
  context,
}: EditorOptions & { context: Context }): ValueEditor | null {
  const editor = editorOf({ info, value, states });
  const behavior = info?.selector?.automation_behavior;

  if (editor?.type !== "choice" || !behavior) return editor;

  const words = context.texts.behaviors[String(asRecord(behavior).mode)] ?? {};

  const options = editor.options.map((option): ChoiceOption => {
    const word = words[option.value];

    return word ? { ...option, label: word.label, sub: word.hint, isSubPlain: true } : option;
  });

  return { ...editor, options };
}

type FieldTextOptions = FieldValue & { editor: ValueEditor | null; context: Context };

function fieldText({ info, value, editor, context }: FieldTextOptions): string {
  const states = statesText({ value, editor, context });
  if (states !== null) return states;
  if (isThresholdField(info)) {
    return thresholdText({ value, entityNames: context.names, texts: context.texts });
  }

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
  /** What the fields that take a state are about. */
  states: BlockStates;
  context: Context;
};

/** Set fields as "name: value"; fields still at their default are left out to keep it short. */
export function fieldChips({
  values,
  valuesPath,
  entry,
  states,
  context,
}: FieldChipsOptions): BlockChip[] {
  return Object.entries(values).flatMap(([field, value]): BlockChip[] => {
    const info = entry?.fields[field];

    if (isDefault({ info, value })) return [];

    const label = info?.name ?? field;
    const isEmpty = value === null || value === "";
    const isAsked = isEmpty && context.missingPaths.has([...valuesPath, field].join("."));
    if (isAsked) return askingChip({ info, states, context, title: label, valuesPath, field });

    const editor = fieldEditor({ info, value, states, context });
    const text = fieldText({ info, value, editor, context });
    const edit: ChipEdit | undefined = editor
      ? {
          path: [...valuesPath, field],
          title: label,
          editor,
          value,
          isRemovable: info?.required !== true,
        }
      : undefined;

    return [{ kind: "value", label, text, edit, ...lockOf(info) }];
  });
}

/**
 * A field an own blueprint's "Fest" left without a value (0.17.0): the field of its kind, as when it
 * is not set. Before, a number typed there was saved as a text, and a duration had no field at all.
 */
function askingChip({
  info,
  states,
  context,
  title,
  valuesPath,
  field,
}: Omit<EditorOptions, "value"> & {
  context: Context;
  title: string;
  valuesPath: ConfigPath;
  field: string;
}): BlockChip[] {
  const editor = fieldEditor({ info, value: undefined, states, context });
  // Still the `null` that stands there: the place has its tile under "Fest eingestellt"
  const edit: ChipEdit | undefined = editor
    ? {
        path: [...valuesPath, field],
        title,
        editor,
        value: null,
        isRemovable: false,
        isAsked: true,
      }
    : undefined;

  return [{ kind: "value", text: title, isMissing: true, edit, ...lockOf(info) }];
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
  states,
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
    const editor = fieldEditor({ info, value, states, context });
    const label = info.name ?? field;

    if (!editor) return [];

    const text = fieldText({ info, value, editor, context });

    const edit: ChipEdit = {
      path: [...valuesPath, field],
      title: label,
      editor,
      value: values[field],
      fallback: info.default,
      isRemovable: !info.required,
    };

    return [{ kind: "value", label, text, edit }];
  });
}

export type MissingFieldsOptions = Omit<FieldChipsOptions, "context">;

/** Required catalog fields without a default that are not set yet. */
export function missingFields({
  values,
  valuesPath,
  entry,
  states,
}: MissingFieldsOptions): BlockChip[] {
  if (!entry) return [];

  return Object.entries(entry.fields).flatMap(([field, info]): BlockChip[] => {
    if (field in values || !needsValue(info)) return [];

    const editor = editorOf({ info, value: undefined, states });
    const title = info.name ?? field;

    // Nothing to open, but still missing: HA refuses the block without its threshold
    if (isThresholdField(info)) {
      return [{ kind: "value", text: title, isMissing: true, ...lockOf(info) }];
    }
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

export type AddableFieldsOptions = Omit<FieldChipsOptions, "context">;

/** Optional catalog fields the block does not set yet; required ones are asked for or at default. */
export function addableFields({
  values,
  valuesPath,
  entry,
  states,
}: AddableFieldsOptions): ChipEdit[] {
  if (!entry) return [];

  return Object.entries(entry.fields).flatMap(([field, info]): ChipEdit[] => {
    if (field in values || info.required) return [];

    const editor = editorOf({ info, value: undefined, states });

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
