// Copied from core/blueprints/visibility.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { hasOwn, isRecord, own, type Raw } from "./tree";

/**
 * `visible` of blueprint inputs and sections (HA 2026.11, `helpers/field_visibility.py`): an input
 * is shown only while its conditions hold for the values of the other inputs. HA's rules:
 *
 * - `visible: true | false`, one condition, or a list of conditions (all must hold; an empty list
 *   holds).
 * - A condition is `{ field, operator?: eq | not_eq, value: scalar }` (without operator: eq),
 *   `{ field, operator: in | not_in, value: [scalar, …] }` or `{ field, operator: exists |
 *   not_exists }`, nothing else. `field` names an input of the whole blueprint, in any section.
 * - A section's `visible` holds for all of its inputs, on top of their own (`_combine_visible`).
 * - HA compares against the values with the defaults filled in. A hidden input reads as absent to
 *   the other conditions; hiding repeats until nothing changes (`get_hidden_fields`).
 * - A hidden input runs with its default, or with nothing when it has none, whatever value is
 *   stored, and a missing required value of a hidden input is no missing value
 *   (`BlueprintInputs.inputs_with_default`). HA's form hides the row and keeps the stored value.
 */

export const VISIBLE_OPERATOR = {
  eq: "eq",
  notEq: "not_eq",
  in: "in",
  notIn: "not_in",
  exists: "exists",
  notExists: "not_exists",
} as const;
export type VisibleOperator = (typeof VISIBLE_OPERATOR)[keyof typeof VISIBLE_OPERATOR];

export type VisibleScalar = string | number | boolean;

export type VisibleCondition = {
  field: string;
  operator?: VisibleOperator;
  value?: VisibleScalar | VisibleScalar[];
};

/** `visible` as written: kept in this shape, so writing the blueprint again gives the same. */
export type Visible = boolean | VisibleCondition | VisibleCondition[];

/** An input's own `visible` and its section's together: always, never, or all of these. */
export type ShownWhen = boolean | VisibleCondition[];

/** Conditions in one `visible`; HA sets no limit, real blueprints use one or two. */
export const MAX_VISIBLE_CONDITIONS = 20;
/** Values of one `in` / `not_in` list. */
export const MAX_VISIBLE_VALUES = 100;
/** Length of `field` (an input name, at most 100 characters) and of a compared text. */
export const MAX_VISIBLE_FIELD_LENGTH = 100;
export const MAX_VISIBLE_TEXT_LENGTH = 500;

/** Why a `visible` is refused; the path names the place. */
export const VISIBLE_PROBLEM = {
  /** Not true, false, a condition or a list of conditions. */
  wrongType: "wrongType",
  /** A key a condition does not have (or `value` with exists / not_exists). */
  unknownKey: "unknownKey",
  /** `field` missing, not a text, empty or too long. */
  badField: "badField",
  /** An operator HA does not know. */
  badOperator: "badOperator",
  /** `value` missing, of the wrong kind for the operator, or a text too long. */
  badValue: "badValue",
  /** More conditions or more values than allowed. */
  limit: "limit",
} as const;
export type VisibleProblemCode = (typeof VISIBLE_PROBLEM)[keyof typeof VISIBLE_PROBLEM];

export type VisibleProblem = { reason: VisibleProblemCode; path: string };

const CONDITION_KEYS = new Set(["field", "operator", "value"]);
const OPERATORS: ReadonlySet<string> = new Set(Object.values(VISIBLE_OPERATOR));
const SCALAR_OPERATORS: ReadonlySet<string> = new Set([
  VISIBLE_OPERATOR.eq,
  VISIBLE_OPERATOR.notEq,
]);
const LIST_OPERATORS: ReadonlySet<string> = new Set([VISIBLE_OPERATOR.in, VISIBLE_OPERATOR.notIn]);

/**
 * `visible` checked against HA's schema (`VISIBLE_SCHEMA`), as a fresh copy with only what the
 * schema allows; null and the problems when it does not fit.
 *
 * @example readVisible({ field: "morning_enabled", value: true }, "p").visible
 *   // { field: "morning_enabled", value: true }
 */
export function readVisible(
  raw: unknown,
  path: string,
): { visible: Visible | null; problems: VisibleProblem[] } {
  const problems: VisibleProblem[] = [];
  const report = (reason: VisibleProblemCode, at: string) => problems.push({ reason, path: at });

  if (typeof raw === "boolean") return { visible: raw, problems };
  if (Array.isArray(raw)) {
    if (raw.length > MAX_VISIBLE_CONDITIONS) {
      report(VISIBLE_PROBLEM.limit, path);
      return { visible: null, problems };
    }
    const conditions = raw.map((item, index) => readCondition(item, `${path}.${index}`, report));
    if (problems.length > 0) return { visible: null, problems };
    return { visible: conditions as VisibleCondition[], problems };
  }
  if (isRecord(raw)) {
    const condition = readCondition(raw, path, report);
    return { visible: problems.length > 0 ? null : condition, problems };
  }
  report(VISIBLE_PROBLEM.wrongType, path);
  return { visible: null, problems };
}

function readCondition(
  raw: unknown,
  path: string,
  report: (reason: VisibleProblemCode, at: string) => void,
): VisibleCondition | null {
  if (!isRecord(raw)) {
    report(VISIBLE_PROBLEM.wrongType, path);
    return null;
  }
  let found = 0;
  const note = (reason: VisibleProblemCode, at: string) => {
    found += 1;
    report(reason, at);
  };
  for (const key of Object.keys(raw))
    if (!CONDITION_KEYS.has(key)) note(VISIBLE_PROBLEM.unknownKey, `${path}.${key}`);

  const field = own(raw, "field");
  if (typeof field !== "string" || field === "" || field.length > MAX_VISIBLE_FIELD_LENGTH)
    note(VISIBLE_PROBLEM.badField, `${path}.field`);

  const operator = own(raw, "operator");
  const hasOperator = hasOwn(raw, "operator");
  if (hasOperator && (typeof operator !== "string" || !OPERATORS.has(operator))) {
    note(VISIBLE_PROBLEM.badOperator, `${path}.operator`);
    return null;
  }
  const op = (hasOperator ? operator : VISIBLE_OPERATOR.eq) as VisibleOperator;
  const value = own(raw, "value");
  const valuePath = `${path}.value`;

  let clean: VisibleScalar | VisibleScalar[] | undefined;
  if (SCALAR_OPERATORS.has(op)) {
    if (!isScalar(value)) note(VISIBLE_PROBLEM.badValue, valuePath);
    else clean = value;
  } else if (LIST_OPERATORS.has(op)) {
    if (!Array.isArray(value)) note(VISIBLE_PROBLEM.badValue, valuePath);
    else if (value.length > MAX_VISIBLE_VALUES) note(VISIBLE_PROBLEM.limit, valuePath);
    else if (!value.every(isScalar)) note(VISIBLE_PROBLEM.badValue, valuePath);
    else clean = [...value];
  } else if (hasOwn(raw, "value")) {
    // exists / not_exists take no value: HA's schema refuses the extra key
    note(VISIBLE_PROBLEM.unknownKey, valuePath);
  }

  if (found > 0) return null;
  return {
    field: field as string,
    ...(hasOperator ? { operator: op } : {}),
    ...(clean !== undefined ? { value: clean } : {}),
  };
}

/** HA's `str | int | float | bool`; texts within the length limit, numbers finite. */
function isScalar(value: unknown): value is VisibleScalar {
  if (typeof value === "string") return value.length <= MAX_VISIBLE_TEXT_LENGTH;
  if (typeof value === "number") return Number.isFinite(value);
  return typeof value === "boolean";
}

/**
 * A section's and an input's `visible` together, like HA's `_combine_visible`: false wins, true and
 * nothing drop out, the conditions of both must hold.
 *
 * @example combineVisible({ field: "a", value: 1 }, undefined) // [{ field: "a", value: 1 }]
 */
export function combineVisible(...options: (Visible | undefined)[]): ShownWhen {
  const conditions: VisibleCondition[] = [];
  for (const visible of options) {
    if (visible === undefined || visible === true) continue;
    if (visible === false) return false;
    conditions.push(...(Array.isArray(visible) ? visible : [visible]));
  }
  return conditions.length === 0 ? true : conditions;
}

/** Python's `==` for the values HA compares: `True == 1`, `1 == 1.0`, a text only equals a text. */
function pyEquals(left: unknown, right: unknown): boolean {
  const isNumeric = (value: unknown) => typeof value === "number" || typeof value === "boolean";
  if (isNumeric(left) && isNumeric(right)) return Number(left) === Number(right);
  if (typeof left === "string" && typeof right === "string") return left === right;
  return false;
}

/** HA's `evaluate_condition` against the values with defaults (`data.get(field)`). */
export function conditionHolds(condition: VisibleCondition, data: Raw): boolean {
  const actual = own(data, condition.field);
  const list = Array.isArray(condition.value) ? condition.value : [];
  switch (condition.operator ?? VISIBLE_OPERATOR.eq) {
    case VISIBLE_OPERATOR.eq:
      return pyEquals(condition.value, actual);
    case VISIBLE_OPERATOR.notEq:
      return !pyEquals(condition.value, actual);
    case VISIBLE_OPERATOR.in:
      return list.some((item) => pyEquals(item, actual));
    case VISIBLE_OPERATOR.notIn:
      return !list.some((item) => pyEquals(item, actual));
    case VISIBLE_OPERATOR.exists:
      return !(actual === undefined || actual === null || actual === "");
    case VISIBLE_OPERATOR.notExists:
      return actual === undefined || actual === null || actual === "";
    default:
      return false;
  }
}

export function isShown(shownWhen: ShownWhen, data: Raw): boolean {
  if (typeof shownWhen === "boolean") return shownWhen;
  return shownWhen.every((condition) => conditionHolds(condition, data));
}

/** An input as the visibility needs it. */
export type VisibilityInput = {
  key: string;
  shownWhen: ShownWhen;
  hasDefault: boolean;
  default?: unknown;
};

/**
 * The inputs HA hides with these values (`get_hidden_fields` on `inputs_with_default`): the given
 * values with the defaults filled in, a hidden input taken out, again until nothing changes.
 *
 * @param values - The stored values, as HA gets them (HomeAce leaves empty ones out).
 */
export function hiddenInputs({
  inputs,
  values,
}: {
  inputs: VisibilityInput[];
  values: Raw;
}): Set<string> {
  const hidden = new Set<string>();
  if (inputs.every((input) => input.shownWhen === true)) return hidden;

  // Without a prototype: keys are input names, never reach Object.prototype
  const data = Object.create(null) as Raw;
  for (const key of Object.keys(values)) data[key] = values[key];
  for (const input of inputs)
    if (!hasOwn(data, input.key) && input.hasDefault) data[input.key] = input.default;

  let isChanged = true;
  while (isChanged) {
    isChanged = false;
    for (const input of inputs) {
      if (hidden.has(input.key) || isShown(input.shownWhen, data)) continue;
      hidden.add(input.key);
      delete data[input.key];
      isChanged = true;
    }
  }
  return hidden;
}

/** Inputs and sections with their `visible`, as a blueprint model and a recipe both have them. */
export function visibilityInputs({
  inputs,
  sections,
}: {
  inputs: {
    key: string;
    visible?: Visible;
    hasDefault: boolean;
    default?: unknown;
    section: string | null;
  }[];
  sections: { key: string; visible?: Visible }[];
}): VisibilityInput[] {
  const sectionVisible = new Map(sections.map((section) => [section.key, section.visible]));
  return inputs.map((input) => ({
    key: input.key,
    shownWhen: combineVisible(
      input.section === null ? undefined : sectionVisible.get(input.section),
      input.visible,
    ),
    hasDefault: input.hasDefault,
    ...(input.hasDefault ? { default: input.default } : {}),
  }));
}

/** The values without empty ones (null, "", [], {}), as HomeAce stores them for HA. */
export function withoutEmptyValues(values: Raw): Raw {
  const kept: Raw = {};
  for (const key of Object.keys(values)) if (!isEmptyValue(values[key])) kept[key] = values[key];
  return kept;
}

function isEmptyValue(value: unknown): boolean {
  if (value === undefined || value === null || value === "") return true;
  if (Array.isArray(value)) return value.length === 0;
  return isRecord(value) && Object.keys(value).length === 0;
}
