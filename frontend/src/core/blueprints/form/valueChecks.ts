// Copied from core/blueprints/form/valueChecks.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { isRecord, own, type Raw } from "../import/tree";

/** What is wrong with a value of a form field; the frontend says the codes in the user's language. */
export const VALUE_PROBLEM = {
  /** The entity, device or area is not in the home. */
  notInHome: "notInHome",
  /** The entity or device does not fit the filter (a lamp where a motion sensor belongs). */
  wrongKind: "wrongKind",
  /** Several values where the field takes one. */
  notMultiple: "notMultiple",
  /** Below `min` or above `max`. */
  outOfRange: "outOfRange",
  /** Not one of the options of a select. */
  notAnOption: "notAnOption",
  /** The wrong type (text for a number, …). */
  wrongType: "wrongType",
  /** A duration HA cannot read ("5 min"); it only warns, a formula may take it. */
  notADuration: "notADuration",
} as const;
export type ValueProblemCode = (typeof VALUE_PROBLEM)[keyof typeof VALUE_PROBLEM];

export type ValueProblem = { code: ValueProblemCode; params?: Record<string, string | number> };

/** A number as it is, a text read as one, anything else NaN. */
function numberOf(value: unknown): number {
  if (typeof value === "number") return value;
  return typeof value === "string" ? Number(value) : Number.NaN;
}

export function checkNumber(value: unknown, options: Raw): ValueProblem[] {
  const number = numberOf(value);
  if (!Number.isFinite(number)) return [{ code: VALUE_PROBLEM.wrongType }];
  const min = own(options, "min");
  const max = own(options, "max");
  const isBelow = typeof min === "number" && number < min;
  const isAbove = typeof max === "number" && number > max;
  if (!isBelow && !isAbove) return [];
  const params: Record<string, number> = {};
  if (typeof min === "number") params.min = min;
  if (typeof max === "number") params.max = max;
  return [{ code: VALUE_PROBLEM.outOfRange, params }];
}

export function checkOption(value: unknown, options: Raw): ValueProblem[] {
  if (own(options, "custom_value") === true) return [];
  const allowed = optionValues(own(options, "options"));
  return typeof value === "string" && allowed.includes(value)
    ? []
    : [{ code: VALUE_PROBLEM.notAnOption }];
}

/** The values of a select: `["a", "b"]` or `[{ value, label }]`. */
export function optionValues(options: unknown): string[] {
  if (!Array.isArray(options)) return [];
  return (options as unknown[])
    .map((option) => (isRecord(option) ? own(option, "value") : option))
    .filter((value): value is string => typeof value === "string");
}
