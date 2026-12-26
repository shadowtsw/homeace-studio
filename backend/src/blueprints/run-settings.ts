import { INPUT_TAG } from "../core/blueprints/import/blueprintFormat";
import { isInputRef, isRecord, own, type Raw } from "../core/blueprints/import/tree";
import type { Recipe } from "../core/blueprints/recipe/recipe";
import {
  fieldsMisfit,
  iconMisfit,
  initialStateMisfit,
  MAX_EXCEEDED_CHOICES,
  maxExceededMisfit,
  traceMisfit,
  type Misfit,
} from "./beside-settings";
import { isPyIntFrom } from "./py-values";

/**
 * How an automation or script runs when it is started again (`make_script_schema` in HA's
 * helpers/script.py, read and tried in the container of 2026.12.3). HA saves a blueprint that sets
 * them wrong without a word and then cannot set up a single flow on it (0.17.3, Fund 79). The same for
 * the other keys beside the steps (Fund 93, `beside-settings.ts`).
 */
export const RUN_SETTING = {
  mode: "mode",
  max: "max",
  maxExceeded: "max_exceeded",
  trace: "trace",
  initialState: "initial_state",
  icon: "icon",
  fields: "fields",
} as const;
export type RunSetting = (typeof RUN_SETTING)[keyof typeof RUN_SETTING];

/** HA's run modes, written exactly so (`SCRIPT_MODE_CHOICES`). */
export const RUN_MODES: readonly string[] = ["single", "restart", "queued", "parallel"];
/** HA's least `max`, whatever the mode (`Range(min=2)`). */
export const RUN_MAX_FROM = 2;
/** A value is shown in a sentence up to this length. */
const SHOWN_MAX_LENGTH = 40;

/** A run setting HA would not take: which, its value as text (with the place below it), and who gives it. */
export type RunSettingProblem = {
  setting: RunSetting;
  value: string;
  /** The ingredient that gives it, else the blueprint's name (a fixed value of the file). */
  name: string;
};

/**
 * The first run setting of a filled-in flow that HA refuses; null when HA takes them (or none is
 * set: HA takes its defaults). `own`: the flow's own keys; a value from there names the blueprint.
 */
export function runSettingIn(recipe: Recipe, config: Raw, own: Raw = {}): RunSettingProblem | null {
  for (const setting of Object.values(RUN_SETTING)) {
    if (!Object.hasOwn(config, setting)) continue;
    const found = MISFIT_OF[setting](config[setting]);
    if (!found) continue;
    const name = Object.hasOwn(own, setting) ? recipe.name : nameAt(recipe, setting, found.at);
    return { setting, value: shownValue(found), name };
  }
  return null;
}

const whole = (isTaken: boolean, value: unknown): Misfit | null =>
  isTaken ? null : { at: [], value };

/** Where HA stops in each setting, null when it takes it. */
const MISFIT_OF: Record<RunSetting, (value: unknown) => Misfit | null> = {
  mode: (value) => whole(typeof value === "string" && RUN_MODES.includes(value), value),
  max: (value) => whole(isRunMax(value), value),
  max_exceeded: maxExceededMisfit,
  trace: traceMisfit,
  initial_state: initialStateMisfit,
  icon: iconMisfit,
  fields: fieldsMisfit,
};

/** HA's `Coerce(int)` then at least 2 (`isPyIntFrom`): true and false are 1 and 0, too few. */
export const isRunMax = (value: unknown): boolean => isPyIntFrom(value, RUN_MAX_FROM);

/**
 * The name of the ingredient whose `!input` stands at this key of the blueprint, or above the place
 * below it where HA stops (`at`), else the blueprint's name.
 */
function nameAt(recipe: Recipe, setting: RunSetting, at: string[]): string {
  let place = own(recipe.flow, setting);
  for (const key of at) {
    if (isInputRef(place)) break;
    place = isRecord(place) ? own(place, key) : undefined;
  }
  const key = isInputRef(place) ? place[INPUT_TAG] : null;
  return recipe.ingredients.find((item) => item.key === key)?.name ?? recipe.name;
}

/** The value as a short text: a text as it is, anything else as JSON; the place below in front. */
function shownValue({ at, value }: Misfit): string {
  const shown = typeof value === "string" ? value : (JSON.stringify(value) ?? String(value));
  const text = at.length > 0 ? `${at.join(".")}: ${shown}` : shown;
  return text.length > SHOWN_MAX_LENGTH ? `${text.slice(0, SHOWN_MAX_LENGTH - 1)}…` : text;
}

/** HA's own words for each, for the log and next to HA's reasons. */
const REASON: Record<RunSetting, string> = {
  max: `value must be at least ${RUN_MAX_FROM}`,
  mode: `value must be one of ${RUN_MODES.join(", ")}`,
  max_exceeded: `value must be one of ${MAX_EXCEEDED_CHOICES.join(", ")}`,
  trace: "expected a mapping with stored_traces, a whole number of 0 or more",
  initial_state: "invalid boolean value",
  icon: 'Icons should be specified in the form "prefix:name"',
  fields:
    "expected a mapping of fields with name, description, example, default, advanced, required and one selector",
};

/** HA's own words for it, for the log and next to HA's reasons. */
export function runSettingReason({ setting }: RunSettingProblem): string {
  return `${setting}: ${REASON[setting]}`;
}
