import type { Raw } from "@/core/blueprints/import/tree";

import { MARK, MARK_TARGET_FORMS, MARK_WHOLE, type MarkTargetForm } from "./inputMarks";

/**
 * Where a recipe's flow has the target of a block, and how an ingredient stood in it. Only a `target`
 * next to the action (trigger, condition) is one: HA takes no plain text there, so the flow view gets
 * a target that names entities. A field of the same name in `data` or `variables` is any value, and
 * goes through unchanged.
 */

/** What a value of the flow is: part of the flow itself, a block's target or its entities, or data. */
export type FlowSpot = "flow" | "target" | "targetEntity" | "data";

/** What makes a record a block with a target; HA's newer triggers and conditions have one too. */
const BLOCK_KEYS = ["action", "service", "service_template", "trigger", "platform", "condition"];
/** Values of a block's fields, not blocks: whatever stands below is data. */
const DATA_KEYS: ReadonlySet<string> = new Set([
  "data",
  "data_template",
  "event_data",
  "event_data_template",
  "fields",
  "for_each",
  "metadata",
  "options",
  "trigger_variables",
  "variables",
]);

type SpotOptions = {
  key: string;
  /** The record the key stands in, and what that record is. */
  parent: Raw;
  spot: FlowSpot;
};

/** What the value of a key is. */
export function spotOf({ key, parent, spot }: SpotOptions): FlowSpot {
  if (spot === "target") return key === "entity_id" ? "targetEntity" : "data";
  if (spot !== "flow" || DATA_KEYS.has(key)) return "data";
  if (key !== "target") return "flow";
  return BLOCK_KEYS.some((name) => name in parent) ? "target" : "data";
}

/** What the items of a list are: a list of targets or of their entities is only data. */
export const spotOfItem = (spot: FlowSpot): FlowSpot => (spot === "flow" ? "flow" : "data");

type TargetMarkOptions = {
  key: string;
  form: MarkTargetForm;
  /** Ingredients that stand for a whole target. */
  targetKeys: ReadonlySet<string>;
};

/**
 * The marker of an ingredient in a target. It names its form only where that is not the usual one of
 * the ingredient (`isWholeTarget`), so the way back is word for word.
 */
export function targetMark({ key, form, targetKeys }: TargetMarkOptions): string {
  const usual = targetKeys.has(key) ? MARK_TARGET_FORMS.whole : MARK_TARGET_FORMS.entity;
  return form === usual ? MARK + key : `${MARK.slice(0, -1)}_${form}.${key}`;
}

/** The ingredient that is the whole of a block's target; null when the target only holds it. */
export function wholeTargetKey(target: Raw, targetKeys: ReadonlySet<string>): string | null {
  const only = Object.keys(target).length === 1 ? target.entity_id : undefined;
  const found = typeof only === "string" ? MARK_WHOLE.exec(only) : null;
  const key = found?.[1];
  if (!found || key === undefined) return null;
  const form = found[0].slice(MARK.length - 1, -key.length - 1);
  if (form === "") return targetKeys.has(key) ? key : null;
  return form === `_${MARK_TARGET_FORMS.whole}` ? key : null;
}
