// Copied from core/blueprints/form/valueModes.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { isRecord, own, valueAt, type Raw } from "../import/tree";

/**
 * Which kind of value a place takes (probe10 on HA 2026.12.0b3, Stelle für Stelle):
 * - a formula works in actions, waits, repeats, `for` and variables;
 * - numeric_state `above` / `below` take no formula, but a helper's entity ID straight away;
 * - a time trigger takes a formula and then never fires (trap): only fixed or a date/time helper;
 * - `trigger_variables` and `max` take fixed values only;
 * - a few settings of a step take fixed values only too (`FIXED_STEP_KEYS`), and so does every field of
 *   a device action (HA 2025.8.0 and 2026.12.3 refuse to save, 30.12.).
 * "Je nachdem" is a formula, so it goes only where a formula goes (probe15: `numeric_state` refuses).
 */
export type ValueModes = {
  fixed: true;
  /** A helper as its entity ID in place of the value (numeric_state, time, state condition). */
  helperEntity: boolean;
  /** A formula (and with it a helper read by a formula, and "Je nachdem"). */
  formula: boolean;
};

const ONLY_FIXED: ValueModes = { fixed: true, helperEntity: false, formula: false };
const FORMULA: ValueModes = { fixed: true, helperEntity: false, formula: true };
const HELPER_ENTITY: ValueModes = { fixed: true, helperEntity: true, formula: false };

const TRIGGER_LISTS = new Set(["trigger", "triggers"]);
const CONDITION_LISTS = new Set(["condition", "conditions"]);
/** Keys whose value is a list of conditions inside actions and other conditions. */
const NESTED_CONDITION_KEYS = new Set(["if", "conditions", "condition", "while", "until"]);
/** Triggers and conditions that render their `for`; a device's own one refuses a formula. */
const FOR_TYPES = new Set(["state", "numeric_state", "template"]);
/** Settings of a step itself HA takes no formula for (`data` of the same name does). */
const FIXED_STEP_KEYS = new Set(["continue_on_error", "continue_on_timeout", "enabled", "scene"]);

/**
 * The kinds of value the place at `path` of a flow takes.
 *
 * @example valueModesAt(flow, "triggers.0.above") // numeric_state: fixed or a helper's entity ID
 */
export function valueModesAt(flow: Raw, path: string): ValueModes {
  const parts = path.split(".");
  const top = parts[0] ?? "";
  const key = parts.at(-1) ?? "";

  if (
    top === "trigger_variables" ||
    (parts.length === 1 && ["max", "mode", "max_exceeded"].includes(top))
  ) {
    return ONLY_FIXED;
  }
  if (top === "variables") return FORMULA;

  const block = enclosingBlock(flow, parts);
  if (!block) return TRIGGER_LISTS.has(top) || CONDITION_LISTS.has(top) ? ONLY_FIXED : FORMULA;

  if (block.isTriggerOrCondition) return checkModes(block.raw, key);
  return isFixedOfStep({ step: block.raw, key, isOwnKey: block.isParent }) ? ONLY_FIXED : FORMULA;
}

/** A setting of the step itself HA refuses a formula for, or any field of a device action. */
function isFixedOfStep({
  step,
  key,
  isOwnKey,
}: {
  step: Raw;
  key: string;
  isOwnKey: boolean;
}): boolean {
  if (!isOwnKey) return false;
  const isDeviceAction = "device_id" in step && "domain" in step && "type" in step;

  return isDeviceAction || FIXED_STEP_KEYS.has(key) || (key === "error" && "stop" in step);
}

/** Whether the place at `path` belongs to a trigger or condition, not to a step that does something. */
export function isInCheck(flow: Raw, path: string): boolean {
  return enclosingBlock(flow, path.split("."))?.isTriggerOrCondition ?? false;
}

function checkModes(raw: Raw, key: string): ValueModes {
  const type = blockType(raw);
  if (key === "for") return FOR_TYPES.has(type) ? FORMULA : ONLY_FIXED;
  if (type === "numeric_state" && (key === "above" || key === "below")) return HELPER_ENTITY;
  if (type === "time" && ["at", "after", "before"].includes(key)) return HELPER_ENTITY;
  if (type === "state" && key === "state") return HELPER_ENTITY;
  if (type === "template" && key === "value_template") return FORMULA;
  return ONLY_FIXED;
}

function blockType(raw: Raw): string {
  for (const key of ["trigger", "platform", "condition"]) {
    const value = own(raw, key);
    if (typeof value === "string") return value;
  }
  return "";
}

type EnclosingBlock = {
  raw: Raw;
  isTriggerOrCondition: boolean;
  /** The place is a key of the block itself, not one further down (its `data`). */
  isParent: boolean;
};

/**
 * The nearest trigger or condition that holds the place, or null when it sits in an action. Walks
 * down the path and remembers whether each list it passes holds triggers or conditions.
 */
function enclosingBlock(flow: Raw, parts: string[]): EnclosingBlock | null {
  let found: EnclosingBlock | null = null;
  let listKind: "trigger" | "condition" | "action" | null = null;

  for (let index = 0; index < parts.length - 1; index += 1) {
    const part = parts[index] ?? "";
    const isIndex = /^\d+$/.test(part);
    if (!isIndex) {
      if ((index === 0 && TRIGGER_LISTS.has(part)) || part === "wait_for_trigger")
        listKind = "trigger";
      else if (index === 0 && CONDITION_LISTS.has(part)) listKind = "condition";
      else if (NESTED_CONDITION_KEYS.has(part)) listKind = "condition";
      else if (["then", "else", "sequence", "default", "actions", "action"].includes(part))
        listKind = "action";
      else listKind = listKind === "condition" ? listKind : null;
      continue;
    }
    const raw = valueAt(flow, parts.slice(0, index + 1).join("."));
    if (!isRecord(raw)) continue;
    const isTriggerOrCondition =
      listKind === "trigger" || (listKind === "condition" && "condition" in raw);
    found = { raw, isTriggerOrCondition, isParent: index === parts.length - 2 };
  }
  return found;
}
