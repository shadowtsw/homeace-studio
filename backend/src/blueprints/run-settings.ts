import { INPUT_TAG } from "../core/blueprints/import/blueprintFormat";
import { isInputRef, own, type Raw } from "../core/blueprints/import/tree";
import type { Recipe } from "../core/blueprints/recipe/recipe";

/**
 * How an automation or script runs when it is started again (`make_script_schema` in HA's
 * helpers/script.py, read and tried in the container of 2026.12.3). HA saves a blueprint that sets
 * them wrong without a word and then cannot set up a single flow on it (0.17.3, Fund 79).
 */
export const RUN_SETTING = { mode: "mode", max: "max" } as const;
export type RunSetting = (typeof RUN_SETTING)[keyof typeof RUN_SETTING];

/** HA's run modes, written exactly so (`SCRIPT_MODE_CHOICES`). */
export const RUN_MODES: readonly string[] = ["single", "restart", "queued", "parallel"];
/** HA's least `max`, whatever the mode (`Range(min=2)`). */
export const RUN_MAX_FROM = 2;
/** A value is shown in a sentence up to this length. */
const SHOWN_MAX_LENGTH = 40;

/** A run setting HA would not take: which, its value as text, and who gives it. */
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
  for (const setting of [RUN_SETTING.mode, RUN_SETTING.max]) {
    if (!Object.hasOwn(config, setting)) continue;
    const value = config[setting];
    const isTaken = setting === RUN_SETTING.mode ? isRunMode(value) : isRunMax(value);
    if (isTaken) continue;
    const name = Object.hasOwn(own, setting) ? recipe.name : nameAt(recipe, setting);
    return { setting, value: shownValue(value), name };
  }
  return null;
}

function isRunMode(value: unknown): boolean {
  return typeof value === "string" && RUN_MODES.includes(value);
}

/**
 * HA's `Coerce(int)` then at least 2: a number is cut to its whole part (2.7 is 2), a text needs
 * digits (an optional sign, spaces around, `_` between two digits), true and false are 1 and 0,
 * anything else is no number. Never stricter than HA: digits of another script count as fine.
 */
export function isRunMax(value: unknown): boolean {
  if (typeof value === "number") return Number.isFinite(value) && Math.trunc(value) >= RUN_MAX_FROM;
  if (typeof value !== "string") return false;
  const digits = pyStrip(value).replace(/(?<=\p{Nd})_(?=\p{Nd})/gu, "");
  if (!/^[+-]?\p{Nd}+$/u.test(digits)) return false;
  if (!/^[+-]?[0-9]+$/.test(digits)) return true;
  return Number(digits) >= RUN_MAX_FROM;
}

/** Python's `strip()` also takes these as space: FS, GS, RS, US and NEL. */
const PY_SPACE = new Set([0x1c, 0x1d, 0x1e, 0x1f, 0x85].map((code) => String.fromCharCode(code)));
const isPySpace = (char: string) => /\s/u.test(char) || PY_SPACE.has(char);

/** The text without the space Python's `int()` takes around a number. */
function pyStrip(value: string): string {
  const chars = [...value];
  let start = 0;
  let end = chars.length;
  while (start < end && isPySpace(chars[start] ?? "")) start += 1;
  while (end > start && isPySpace(chars[end - 1] ?? "")) end -= 1;
  return chars.slice(start, end).join("");
}

/** The name of the ingredient whose `!input` stands at this key of the blueprint, else its name. */
function nameAt(recipe: Recipe, setting: RunSetting): string {
  const place = own(recipe.flow, setting);
  const key = isInputRef(place) ? place[INPUT_TAG] : null;
  return recipe.ingredients.find((item) => item.key === key)?.name ?? recipe.name;
}

/** The value as a short text: a text as it is, anything else as JSON. */
function shownValue(value: unknown): string {
  const text = typeof value === "string" ? value : (JSON.stringify(value) ?? String(value));
  return text.length > SHOWN_MAX_LENGTH ? `${text.slice(0, SHOWN_MAX_LENGTH - 1)}…` : text;
}

/** HA's own words for it, for the log and next to HA's reasons. */
export function runSettingReason({ setting }: RunSettingProblem): string {
  return setting === RUN_SETTING.max
    ? `max: value must be at least ${RUN_MAX_FROM}`
    : `mode: value must be one of ${RUN_MODES.join(", ")}`;
}
