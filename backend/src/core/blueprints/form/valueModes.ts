// Copied from core/blueprints/form/valueModes.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { WAIT_BRANCHES } from "../../flow/waitBranches";
import { isRecord, own, valueAt, type Raw } from "../import/tree";

/**
 * Which kind of value a place takes (probe10 on HA 2026.12.0b3, Stelle für Stelle):
 * - a formula works in actions, waits, repeats, `for` and variables;
 * - numeric_state `above` / `below` take no formula, but a helper's entity ID straight away;
 * - a time trigger takes a formula and then never fires (trap): only fixed or a date/time helper;
 * - `trigger_variables` and `max` take fixed values only;
 * - a few settings of a step take fixed values only too (`FIXED_STEP_KEYS`), and so does every field of
 *   a device action (HA 2025.8.0 and 2026.12.3 refuse to save, 30.12.);
 * - an event's name, the text of a stop, a step's name and a `response_variable` are kept as text: HA
 *   takes a formula there and never works it out (measured the same way, 30.12.). So are all settings of
 *   the automation or script itself: its name, its description, the `fields` of a script;
 * - a condition used as a step of the actions is a condition like any other.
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
const ACTION_LISTS = new Set(["action", "actions", "sequence"]);
/** Keys that hold triggers, conditions or steps inside a step (or a condition). */
const NESTED_LISTS: ReadonlyMap<string, ListKind> = new Map([
  ...["wait_for_trigger", "triggers"].map((key): [string, ListKind] => [key, "trigger"]),
  ...["if", "conditions", "condition", "while", "until", "or", "and", "not"].map(
    (key): [string, ListKind] => [key, "condition"],
  ),
  ...["then", "else", "sequence", "default", "parallel", "choose", "actions", "action"].map(
    (key): [string, ListKind] => [key, "action"],
  ),
  ...WAIT_BRANCHES.map((key): [string, ListKind] => [key, "action"]),
]);
/** The short way to write a condition: `or: [...]` in place of `condition: or`. */
const SHORT_CONDITIONS = ["or", "and", "not"];
/** What stands in here is data of its own: a key in it is no setting of a step and no condition. */
const DATA_KEYS = new Set([
  "data",
  "data_template",
  "service_data",
  "event_data",
  "event_data_template",
  "target",
  "metadata",
  "variables",
]);
/** Triggers and conditions that render their `for`; a device's own one refuses a formula. */
const FOR_TYPES = new Set(["state", "numeric_state", "template"]);
/** Settings of a step itself HA refuses or never works out a formula for (`data` of the same name does). */
const FIXED_STEP_KEYS = new Set([
  "continue_on_error",
  "continue_on_timeout",
  "enabled",
  "scene",
  "alias",
  "event",
  "stop",
  "response_variable",
]);

/**
 * The kinds of value the place at `path` of a flow takes.
 *
 * @example valueModesAt(flow, "triggers.0.above") // numeric_state: fixed or a helper's entity ID
 */
export function valueModesAt(flow: Raw, path: string): ValueModes {
  const parts = path.split(".");
  const top = parts[0] ?? "";
  const key = parts.at(-1) ?? "";

  if (top === "variables") return FORMULA;

  const block = enclosingBlock(flow, parts);
  // Outside the steps only settings are left, and HA reads those as they are written
  if (!block) return ACTION_LISTS.has(top) ? FORMULA : ONLY_FIXED;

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

type ListKind = "trigger" | "condition" | "action";

type EnclosingBlock = {
  raw: Raw;
  isTriggerOrCondition: boolean;
  /** The place is a key of the block itself, not one further down (its `data`). */
  isParent: boolean;
};

/**
 * The nearest trigger, condition or step that holds the place, or null outside all of them. Walks down
 * the path and remembers what each list it passes holds; the data of a step ends the walk.
 */
function enclosingBlock(flow: Raw, parts: string[]): EnclosingBlock | null {
  let found: EnclosingBlock | null = null;
  let listKind = listKindAtTop(parts[0] ?? "");
  if (!listKind) return null;

  for (let index = 1; index < parts.length; index += 1) {
    const raw = valueAt(flow, parts.slice(0, index).join("."));
    const part = parts[index] ?? "";
    // One trigger, condition or step may stand there without a list around it
    if (isRecord(raw) && listKind) {
      const isTriggerOrCondition = listKind === "trigger" || isCondition(raw);
      found = { raw, isTriggerOrCondition, isParent: index === parts.length - 1 };
    }
    if (DATA_KEYS.has(part)) return found;
    // An index stays in its list; a key of a condition that holds no list ends in the condition
    if (!/^\d+$/.test(part)) listKind = NESTED_LISTS.get(part) ?? null;
  }
  return found;
}

function listKindAtTop(key: string): ListKind | null {
  if (TRIGGER_LISTS.has(key)) return "trigger";
  if (CONDITION_LISTS.has(key)) return "condition";
  return ACTION_LISTS.has(key) ? "action" : null;
}

/** A condition by its own key, wherever it stands: also as a step of the actions. */
function isCondition(raw: Raw): boolean {
  return (
    own(raw, "condition") !== undefined ||
    SHORT_CONDITIONS.some((key) => own(raw, key) !== undefined)
  );
}
