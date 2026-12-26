import { isRecord } from "../core/blueprints/import/tree";
import { isPyBoolean, isPyIntFrom, isPySpace, isPyText, pyStrip } from "./py-values";

/**
 * The other keys beside the steps HA checks only when it sets the flow up (0.17.3, Fund 93): HA
 * saves a blueprint that fills them in wrong without a word, then the automation or script is gone
 * from HA (`make_script_schema` and the schemas of automation and script in 2026.12.3, each answer
 * tried in its container). Each check gives where HA stops, or null when HA takes it.
 */

/** Where in the setting HA stops (`at`: the keys below it, empty for the setting itself) and what stands there. */
export type Misfit = { at: string[]; value: unknown };

const misfit = (value: unknown, at: string[] = []): Misfit => ({ at, value });

/** `max_exceeded`: one of HA's log levels or SILENT, in any case (`Upper`, then `In`; no space taken). */
export const MAX_EXCEEDED_CHOICES: readonly string[] = [
  "SILENT",
  "CRITICAL",
  "FATAL",
  "ERROR",
  "WARNING",
  "WARN",
  "INFO",
  "DEBUG",
  "NOTSET",
];

export function maxExceededMisfit(value: unknown): Misfit | null {
  const isTaken = typeof value === "string" && MAX_EXCEEDED_CHOICES.includes(value.toUpperCase());
  return isTaken ? null : misfit(value);
}

/** `trace`: a mapping with nothing but `stored_traces`, a whole number from 0. */
export function traceMisfit(value: unknown): Misfit | null {
  if (!isRecord(value)) return misfit(value);
  for (const [key, item] of Object.entries(value)) {
    if (key !== "stored_traces" || !isPyIntFrom(item, 0)) return misfit(item, [key]);
  }
  return null;
}

/** `initial_state`: `cv.boolean`. */
export const initialStateMisfit = (value: unknown): Misfit | null =>
  isPyBoolean(value) ? null : misfit(value);

/**
 * A script's `icon`: `cv.icon`, the text stripped holds a ":" and no space. A list is left to HA
 * (Python's text of `["mdi:x"]` passes); a number, true, false, nothing or a mapping never does.
 */
export function iconMisfit(value: unknown): Misfit | null {
  if (Array.isArray(value)) return null;
  if (typeof value !== "string") return misfit(value);
  const text = pyStrip(value);
  return text.includes(":") && ![...text].some(isPySpace) ? null : misfit(value);
}

const FIELD_KEYS = [
  "advanced",
  "default",
  "description",
  "example",
  "name",
  "required",
  "selector",
];
const FIELD_TEXTS = ["description", "example", "name"];
const FIELD_SWITCHES = ["advanced", "required"];

/**
 * A script's `fields`: a mapping of mappings with HA's keys only; name, description and example a
 * text, advanced and required `cv.boolean`, the selector a mapping of exactly one kind. Which kinds
 * there are and what each takes changes with HA's version, so that stays HA's to judge.
 */
export function fieldsMisfit(value: unknown): Misfit | null {
  if (!isRecord(value)) return misfit(value);
  for (const [key, field] of Object.entries(value)) {
    if (!isRecord(field)) return misfit(field, [key]);
    for (const [part, item] of Object.entries(field)) {
      const isTaken =
        FIELD_KEYS.includes(part) &&
        (!FIELD_TEXTS.includes(part) || isPyText(item)) &&
        (!FIELD_SWITCHES.includes(part) || isPyBoolean(item)) &&
        (part !== "selector" || (isRecord(item) && Object.keys(item).length === 1));
      if (!isTaken) return misfit(item, [key, part]);
    }
  }
  return null;
}
