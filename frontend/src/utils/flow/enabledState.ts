/**
 * What `enabled` of a block says. "formula" stands for everything that is neither yes nor no before
 * the flow runs: a template, or an ingredient of a blueprint. Such a value is shown and never
 * replaced by a click (0.17.0, G3).
 */
export type EnabledState = "on" | "off" | "formula";

/** The words HA takes for yes and no instead of `true` and `false` (its `cv.boolean`). */
const ON_WORDS: ReadonlySet<string> = new Set(["1", "true", "yes", "on", "enable"]);
const OFF_WORDS: ReadonlySet<string> = new Set(["0", "false", "no", "off", "disable"]);

/**
 * Reads `enabled` the way HA does; a block without it is on.
 *
 * @example enabledStateOf(undefined) // "on"
 * @example enabledStateOf("no") // "off"
 * @example enabledStateOf("{{ is_state('input_boolean.party', 'on') }}") // "formula"
 */
export function enabledStateOf(value: unknown): EnabledState {
  if (value === undefined || value === null) return "on";
  if (typeof value === "boolean") return value ? "on" : "off";
  if (typeof value === "number") return value === 0 ? "off" : "on";
  if (typeof value !== "string") return "formula";

  const word = value.trim().toLowerCase();
  if (ON_WORDS.has(word)) return "on";

  return OFF_WORDS.has(word) ? "off" : "formula";
}
