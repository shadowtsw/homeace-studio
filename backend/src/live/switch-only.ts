import type { HaEvent } from "../ha/ha.types";
import { FLOW_KIND } from "../editor/editor.model";
import { isSameAttribute, STATE_CHANGED_EVENT, stateObjectOf } from "./live-events";

/** HA sets a saved automation, script or scene up anew: it is unavailable for a moment. */
const UNAVAILABLE = "unavailable";

/** What a run changes at an automation or script; `last_action` is the running block of a script. */
const RUN_VALUES = ["last_triggered", "current", "last_action"];

/**
 * What HA changes beside the state when an entity is only switched, per domain (measured on HA
 * 2025.8.0 and 2026.12.3, every kind saved, reloaded and switched). An allow-list: any other
 * attribute, and any domain that is not here, counts as a real change.
 *
 * Schedules are left out on purpose: saved with other times they turn on or off and change only
 * `next_event`, exactly as when their time comes.
 */
const VALUES_OF_SWITCHING: ReadonlyMap<string, readonly string[]> = new Map([
  [FLOW_KIND.automation, RUN_VALUES],
  [FLOW_KIND.script, RUN_VALUES],
  ["scene", []],
  ["input_boolean", []],
  ["input_button", []],
  ["input_number", []],
  ["input_select", []],
  ["input_text", []],
  ["input_datetime", ["year", "month", "day", "hour", "minute", "second", "timestamp"]],
  ["counter", []],
  ["timer", ["last_transition", "finishes_at", "remaining"]],
]);

/**
 * Whether an event that counts (`isRelevantChange`) says no more than "something was switched, set
 * or ran": its settings, its name and everything made from them are as before. When in doubt it is
 * a real change: that costs a reload, the other way round the page would go on showing what is old.
 */
export function isSwitchOnly({ event_type, data }: HaEvent): boolean {
  if (event_type !== STATE_CHANGED_EVENT || typeof data.entity_id !== "string") return false;
  const values = VALUES_OF_SWITCHING.get(data.entity_id.split(".")[0] ?? "");
  const before = stateObjectOf(data.old_state);
  const after = stateObjectOf(data.new_state);
  if (!values || !before?.attributes || !after?.attributes) return false;
  if (
    [before.state, after.state].some((state) => typeof state !== "string" || state === UNAVAILABLE)
  )
    return false;

  const { attributes: old } = before;
  const { attributes: now } = after;
  return [...new Set([...Object.keys(old), ...Object.keys(now)])].every(
    (key) => values.includes(key) || isSameAttribute(old[key], now[key]),
  );
}
