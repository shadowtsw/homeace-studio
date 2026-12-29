import { asRecord } from "../common/utils/record";
import type { HaState } from "../ha/ha.types";

/** What a number entity takes: its bounds and the step between two values. */
export type ValueLimits = { min?: number; max?: number; step?: number };

/** Entities whose value is set to a number, with their bounds as attributes. */
const NUMBER_DOMAINS: ReadonlySet<string> = new Set(["number", "input_number"]);
const LIMIT_NAMES = ["min", "max", "step"] as const;

/**
 * The bounds of a number entity (0.18, Fund 88), for the value of `number.set_value`. Only finite
 * numbers: an integration may send anything as an attribute. Null when it names none.
 *
 * @example
 * valueLimitsOf({ domain: "number", attributes: { min: 5, max: 30, step: 0.5 } })
 * // { min: 5, max: 30, step: 0.5 }
 */
export function valueLimitsOf({
  domain,
  attributes,
}: {
  domain: string;
  attributes: HaState["attributes"];
}): ValueLimits | null {
  if (!NUMBER_DOMAINS.has(domain)) return null;

  const limits: ValueLimits = {};
  for (const name of LIMIT_NAMES) {
    const value: unknown = asRecord(attributes)[name];
    if (typeof value === "number" && Number.isFinite(value)) limits[name] = value;
  }

  return Object.keys(limits).length > 0 ? limits : null;
}
