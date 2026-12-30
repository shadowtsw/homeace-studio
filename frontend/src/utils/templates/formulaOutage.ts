import { QUOTED_ID } from "./formulaPatterns";

/**
 * What a formula of an action does while an entity it reads is out (measured on HA 2025.8.0 and
 * 2026.12.3): a number without a default ends the run at this step, one with a default counts with
 * it, a plain state sends the word "unavailable" (a field that takes only a number refuses it, which
 * ends the run as well), and `is_state` is false.
 */
export type FormulaOutage =
  | { kind: "stops"; entityId: string }
  | { kind: "default"; value: string }
  | { kind: "word"; entityId: string }
  | { kind: "no"; entityId: string };

/** `states('sensor.x') | float`, `| int(0)`, `| float(default=0)`; the default, when it has one. */
const NUMBER_READ = new RegExp(
  `\\bstates\\(\\s*${QUOTED_ID}\\s*\\)\\s*\\|\\s*(?:float|int)\\b\\s*(?:\\(([^()]*)\\))?`,
  "g",
);
/** `states('sensor.x')` printed as it is: alone between the braces, or joined with a text by `~`. */
const PRINTED_STATE = new RegExp(
  `(?:\\{\\{-?|~)\\s*states\\(\\s*${QUOTED_ID}\\s*\\)\\s*(?=-?\\}\\}|~)`,
  "g",
);
const STATE_QUESTION = new RegExp(`\\bis_state\\(\\s*${QUOTED_ID}\\s*,`, "g");

/** A default that is a plain number, with or without its name. */
const PLAIN_DEFAULT = /^\s*(?:default\s*=\s*)?(-?\d+(?:\.\d+)?)\s*$/;
/** The formula looks after an outage itself: what happens then is written in it, not here. */
const LOOKS_AFTER_OUTAGE = /\bhas_value\b|\bis_number\b|unavailable|unknown/;

/**
 * What to tell under the formula, each thing once, in the order it stands. Only what the text says for
 * sure: a formula that asks for an outage itself, or a default that is computed, gets no line.
 *
 * `isNumberOnly`: the field takes nothing but a number.
 *
 * @example outageOf("{{ states('sensor.t') | float }}") // [{ kind: "stops", entityId: "sensor.t" }]
 * @example outageOf("{{ states('sensor.t') | int(0) }}") // [{ kind: "default", value: "0" }]
 */
export function outageOf(text: string, { isNumberOnly = false } = {}): FormulaOutage[] {
  if (LOOKS_AFTER_OUTAGE.test(text)) return [];

  const found = [
    ...[...text.matchAll(NUMBER_READ)].map((match) => ({ at: match.index, is: numberRead(match) })),
    ...[...text.matchAll(PRINTED_STATE)].map((match) => ({
      at: match.index,
      is: { kind: isNumberOnly ? ("stops" as const) : ("word" as const), entityId: match[2] ?? "" },
    })),
    ...[...text.matchAll(STATE_QUESTION)].map((match) => ({
      at: match.index,
      is: { kind: "no" as const, entityId: match[2] ?? "" },
    })),
  ].sort((first, second) => first.at - second.at);

  const lines = new Map<string, FormulaOutage>();
  for (const { is } of found) if (is) lines.set(JSON.stringify(is), is);

  return [...lines.values()];
}

/** A number read with or without a default; null for a default that is no plain number. */
function numberRead(match: RegExpExecArray): FormulaOutage | null {
  const written = match[3] ?? "";
  if (written.trim() === "") return { kind: "stops", entityId: match[2] ?? "" };

  const value = PLAIN_DEFAULT.exec(written)?.[1];
  return value === undefined ? null : { kind: "default", value };
}
