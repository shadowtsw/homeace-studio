/** Helpers that turn what the user picked or typed into the value HA expects. */

import type { ChipEdit, ValueEditor } from "@/types/editor";
import { asList } from "@/utils/list";

const SECONDS_SUFFIX = ":00";
/** "07:30" without seconds; HA's time fields store "07:30:00". */
const SHORT_TIME = /^\d{1,2}:\d{2}$/;
/** A number as people write it; "007" and "/5" are text. */
const PLAIN_NUMBER = /^[+-]?(?:0|[1-9]\d*)(?:[.,]\d+)?$/;

/**
 * What the editor starts with: the value, also `null`; while it is not set, or an own blueprint still
 * waits for it, what HA takes instead.
 */
export function startValueOf({ value, fallback, isAsked }: ChipEdit): unknown {
  return value === undefined || isAsked ? fallback : value;
}

export type ListValueOptions = {
  selected: string[];
  original: unknown;
  /** The new ones were typed: among numbers a number is meant. */
  isTyped?: boolean;
};

/**
 * The value of a list pick. One entity stays a plain string when it was one before (keeps the
 * config as the user wrote it); several become a list; none removes the value. What was chosen
 * before keeps its type, e.g. a number.
 *
 * @example listValue({ selected: ["light.a"], original: "light.b" }) // "light.a"
 * @example
 * listValue({ selected: ["light.a", "light.b"], original: "light.b" }) // ["light.a", "light.b"]
 */
export function listValue({ selected, original, isTyped = false }: ListValueOptions): unknown {
  const known = asList(original);
  const values = selected.map((item) => {
    const before = known.find((value) => String(value) === item);
    const added = isTyped ? typedValue({ input: item, original: known[0] }) : item;

    return before ?? added;
  });

  if (values.length === 0) return undefined;
  if (values.length === 1 && !Array.isArray(original)) return values[0];

  return values;
}

/** The values a stored value stands for, as strings: "a" → ["a"], ["a", "b"] → ["a", "b"]. */
export function selectedValues(value: unknown): string[] {
  if (value === undefined || value === null) return [];

  return (Array.isArray(value) ? value : [value]).map(String);
}

/** @example timeValue("7:30") // "7:30:00" */
export function timeValue(input: string): string | undefined {
  const trimmed = input.trim();

  if (!trimmed) return undefined;

  return SHORT_TIME.test(trimmed) ? trimmed + SECONDS_SUFFIX : trimmed;
}

/** A typed number; undefined for an empty or unreadable field (removes the value). */
export function numberValue(input: string | number): number | undefined {
  if (typeof input === "number") return Number.isFinite(input) ? input : undefined;

  const normalized = input.trim().replace(",", ".");

  if (!normalized) return undefined;

  const parsed = Number(normalized);

  return Number.isFinite(parsed) ? parsed : undefined;
}

/** Typed text; an empty field removes the value. */
export function textValue(input: string): string | undefined {
  return input.trim() === "" ? undefined : input;
}

export type TypedValueOptions = {
  input: string;
  /** The value before the edit. */
  original: unknown;
  /** Nothing says which type is meant (a formula before, a field HA does not describe). */
  isOpenType?: boolean;
};

/**
 * Typed text as the type the value had: HA tells `5` from "5" and `true` from "true", so a limit
 * or a state that turned into text would no longer match.
 *
 * @example typedValue({ input: "6", original: 5 }) // 6
 * @example typedValue({ input: "6", original: "5" }) // "6"
 * @example typedValue({ input: "6", original: "{{ 5 }}", isOpenType: true }) // 6
 */
export function typedValue({
  input,
  original,
  isOpenType = false,
}: TypedValueOptions): string | number | boolean | undefined {
  const value = textValue(input);

  if (value === undefined) return undefined;
  if (typeof original === "number") return plainNumber(value) ?? value;
  // "+491701234567" is a phone number, not a number
  if (isOpenType && !value.trim().startsWith("+")) return sameNumber(value) ?? value;
  if (typeof original === "boolean" && value === "true") return true;
  if (typeof original === "boolean" && value === "false") return false;

  return value;
}

export type TypedInputOptions = {
  input: string;
  edit: ChipEdit;
  /** The editor it was typed in: the one of a fixed value, or the formula's. */
  editor: ValueEditor;
};

/** What was typed for a value; a fixed one in place of a formula takes the type HA would mean. */
export function typedInput({ input, edit, editor }: TypedInputOptions) {
  const isInPlaceOfFormula = edit.editor.type === "template" && editor.type !== "template";
  const isOpenType = isInPlaceOfFormula && edit.isUndescribed === true;

  return typedValue({ input, original: edit.value, isOpenType });
}

/**
 * The number a text stands for where nothing says that a number is meant: only one that reads the
 * same written back. "1.000" (a thousand) and "2.10" (a version) would lose their zeros.
 */
function sameNumber(text: string): number | undefined {
  const number = plainNumber(text);

  return String(number) === text.trim().replace(",", ".") ? number : undefined;
}

/** The number a text stands for; undefined when it is none, or one JavaScript would round. */
function plainNumber(text: string): number | undefined {
  const trimmed = text.trim();
  if (!PLAIN_NUMBER.test(trimmed)) return undefined;

  const number = numberValue(trimmed);
  const isRounded = Number.isInteger(number) && !Number.isSafeInteger(number);

  return isRounded ? undefined : number;
}
