import { HIDDEN_TEXT_DOMAIN, isHiddenTextMode } from "../core/helpers/hiddenText";
import { isRecord } from "../common/utils/record";

/**
 * The one place that decides which states the browser does not get: the value of a text helper in
 * the mode "password" (Fund 163). Everything that answers with a state asks here (docs/features/
 * helpers.md, "Password helpers"); hidden-texts.sweep.spec.ts walks every GET endpoint and the live
 * messages for one that forgot. Only the tab "Value" (helpers/values/) shows it.
 */

const HIDDEN_PREFIX = `${HIDDEN_TEXT_DOMAIN}.`;

/** Words of HA, never the text of the helper: the lists must go on telling "not available". */
const NO_VALUE_STATES: ReadonlySet<string> = new Set(["unavailable", "unknown"]);

type StateNow = { state: string; attributes?: Record<string, unknown> };

/** A state as an answer carries it: hidden, it is empty and says so. */
export type ShownState = { state: string; isStateHidden?: true };

/** Whether anything in `content` (a config, a trace) names a text helper at all. */
export function namesTextHelper(content: unknown): boolean {
  return (JSON.stringify(content) ?? "").includes(HIDDEN_PREFIX);
}

/** Whether `value` is one of HA's words for "no value", which are never hidden. */
export function isNoValue(value: unknown): boolean {
  return typeof value === "string" && NO_VALUE_STATES.has(value);
}

/** Whether HA's state of an entity right now stays hidden. */
export function isHiddenNow({ entityId, now }: { entityId: string; now: StateNow }): boolean {
  if (!entityId.startsWith(HIDDEN_PREFIX) || isNoValue(now.state)) return false;

  return isHiddenTextMode(now.attributes?.mode);
}

/**
 * HA's state as the lists and live messages give it out.
 *
 * @example shownState({ entityId: "input_text.pin", now }) // { state: "", isStateHidden: true }
 * @example shownState({ entityId: "light.desk", now }) // { state: "on" }
 */
export function shownState(options: { entityId: string; now: StateNow }): ShownState {
  return isHiddenNow(options) ? { state: "", isStateHidden: true } : { state: options.now.state };
}

export type HidesRecordOptions = {
  entityId: string;
  /** The attributes kept with the value (a scene, a trace); a text helper's name its mode. */
  recorded?: unknown;
};

/** Whether a value kept somewhere else than in HA's states stays hidden. */
export type HidesRecord = (options: HidesRecordOptions) => boolean;

/**
 * For values kept in scenes, versions and traces: hidden unless the helper is an open text now and
 * was none of another mode when the value was kept. A helper HA does not know right now (deleted,
 * disabled, HA starting) may have been a password: hidden.
 */
export function hidesRecordOf(states: Iterable<StateNow & { entity_id: string }>): HidesRecord {
  const open = new Set<string>();
  for (const { entity_id, attributes } of states) {
    if (entity_id.startsWith(HIDDEN_PREFIX) && !isHiddenTextMode(attributes?.mode)) {
      open.add(entity_id);
    }
  }

  return ({ entityId, recorded }) => {
    if (!entityId.startsWith(HIDDEN_PREFIX)) return false;
    if (!open.has(entityId)) return true;

    const mode = isRecord(recorded) ? recorded.mode : undefined;
    return mode !== undefined && isHiddenTextMode(mode);
  };
}

/** What stays hidden in scenes and versions, and which of these helpers HA does not know any more. */
export type HiddenInRecords = { hides: HidesRecord; isGone: (entityId: string) => boolean };

/**
 * Like hidesRecordOf, with the text helpers HA has no state for (deleted, renamed, disabled). Without
 * any states HA did not answer: then none counts as gone.
 */
export function hiddenInRecordsOf(
  states: readonly (StateNow & { entity_id: string })[],
): HiddenInRecords {
  const known = new Set(states.map(({ entity_id }) => entity_id));
  const isGone = (entityId: string): boolean =>
    known.size > 0 && entityId.startsWith(HIDDEN_PREFIX) && !known.has(entityId);

  return { hides: hidesRecordOf(states), isGone };
}

/** What stays hidden in runs: whose values, and those the helpers have right now. */
export type HiddenInRuns = { hides: HidesRecord; values: readonly string[] };

/** Like hidesRecordOf, with the values themselves: HA's errors hold them without naming the helper. */
export function hiddenInRunsOf(
  states: readonly (StateNow & { entity_id: string })[],
): HiddenInRuns {
  const hidden = states.filter((now) => isHiddenNow({ entityId: now.entity_id, now }));
  return { hides: hidesRecordOf(states), values: hidden.map(({ state }) => state) };
}
