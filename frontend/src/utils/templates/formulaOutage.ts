import type { FormulaUse } from "@/types/flowChips";

import { QUOTED_TEXT, unquotedText } from "./attributeFormulas";
import { QUOTED_ID, withoutEntityIds } from "./formulaPatterns";

/**
 * What a formula of an action does while an entity it reads is out (measured on HA 2025.8.0 and
 * 2026.12.3): a number without a default ends the run at this step, one with a default counts with
 * it, a plain state sends the word "unavailable" (a field that takes only a number refuses it, which
 * ends the run as well), and `is_state` is false. A formula a blueprint reads as a variable is worked
 * out before the first step: one that fails keeps the run from starting at all, any other result only
 * fills the variable. What comes of it there the blueprint decides, so no line says it.
 *
 * With `attribute` it is about an attribute the entity does not have right now, or all of them while it
 * is out. HA reads nothing then (None), which is worse than a state: alone it ends the run even in a
 * text, joined with other text or handed to a script it sends the word "None".
 */
export type FormulaOutage =
  | { kind: "stops" | "noStart" | "word" | "no"; entityId: string; attribute?: string }
  | { kind: "default"; value: string }
  | { kind: "default"; value: string; entityId: string; attribute: string };

type OutageUse = Pick<FormulaUse, "isNumberOnly" | "isWordRefused" | "isTakenAsIs" | "isBeforeRun">;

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

/** `state_attr('sun.sun', 'elevation')`: the ID is group 2, the name group 3 or 4. */
const ATTRIBUTE = `\\bstate_attr\\(\\s*${QUOTED_ID}\\s*,\\s*${QUOTED_TEXT}\\s*\\)`;
const NUMBER_ATTRIBUTE = new RegExp(
  `${ATTRIBUTE}\\s*\\|\\s*(?:float|int)\\b\\s*(?:\\(([^()]*)\\))?`,
  "g",
);
const PRINTED_ATTRIBUTE = new RegExp(`(?:\\{\\{-?|~)\\s*${ATTRIBUTE}\\s*(?=-?\\}\\}|~)`, "g");
/** Nothing cannot be counted with: `state_attr(…) + 1`, `2 * state_attr(…)`. */
const COUNTED_ATTRIBUTE = new RegExp(`${ATTRIBUTE}(?=\\s*(?:[+*/]|-(?!\\}\\})))`, "g");
const ATTRIBUTE_COUNTED_LAST = new RegExp(`(?:[+*/]|[^{%]-)\\s*${ATTRIBUTE}(?!\\s*\\|)`, "g");
const ATTRIBUTE_QUESTION = new RegExp(
  `\\bis_state_attr\\(\\s*${QUOTED_ID}\\s*,\\s*${QUOTED_TEXT}\\s*,`,
  "g",
);
const ONLY_ATTRIBUTE = new RegExp(`^\\s*\\{\\{-?\\s*${ATTRIBUTE}\\s*-?\\}\\}\\s*$`);
/** The formula asks whether the attribute is there. */
const LOOKS_AFTER_ATTRIBUTE =
  /\bis\s+(?:not\s+)?(?:none|number|string|defined)\b|\bif\s+(?:not\s+)?state_attr\b/i;

/** A default that is a plain number, with or without its name. */
const PLAIN_DEFAULT = /^\s*(?:default\s*=\s*)?(-?\d+(?:\.\d+)?)\s*$/;
/**
 * The formula looks after an outage itself: what happens then is written in it, not here. Read without
 * its entity IDs: `sensor.unavailable_entities` asks for nothing.
 */
const LOOKS_AFTER_OUTAGE = /\bhas_value\b|\bis_number\b|unavailable|unknown/;

/**
 * What to tell under the formula, each thing once, in the order it stands. Only what the text says for
 * sure: a formula that asks for an outage itself, or a default that is computed, gets no line.
 *
 * @example outageOf("{{ states('sensor.t') | float }}") // [{ kind: "stops", entityId: "sensor.t" }]
 * @example outageOf("{{ states('sensor.t') | int(0) }}") // [{ kind: "default", value: "0" }]
 */
export function outageOf(text: string, use: OutageUse = {}): FormulaOutage[] {
  if (LOOKS_AFTER_OUTAGE.test(withoutEntityIds(text))) return [];

  const wordKind = use.isNumberOnly || use.isWordRefused ? "stops" : "word";
  const found: Found[] = [
    ...attributesOut(text, use),
    ...[...text.matchAll(NUMBER_READ)].map((match) => ({
      at: match.index,
      is: numberRead(match, use),
    })),
    ...[...text.matchAll(PRINTED_STATE)].map((match) => ({
      at: match.index,
      is: use.isBeforeRun ? null : ({ kind: wordKind, entityId: match[2] ?? "" } as const),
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

type Found = { at: number; is: FormulaOutage | null };

/** The same for the attributes a formula reads. */
function attributesOut(text: string, use: OutageUse): Found[] {
  if (LOOKS_AFTER_ATTRIBUTE.test(text)) return [];

  const failed = use.isBeforeRun ? "noStart" : "stops";
  const isSentAlone = ONLY_ATTRIBUTE.test(text) && !use.isTakenAsIs;
  const printed = isSentAlone || use.isNumberOnly || use.isWordRefused ? "stops" : "word";
  const lines = (pattern: RegExp, kind: "stops" | "noStart" | "word" | "no"): Found[] =>
    [...text.matchAll(pattern)].map((match) => ({
      at: match.index,
      is: { kind, ...attributeIn(match) },
    }));

  return [
    ...[...text.matchAll(NUMBER_ATTRIBUTE)].map((match) => {
      const written = match[5] ?? "";
      const value = PLAIN_DEFAULT.exec(written)?.[1];
      if (written.trim() === "") {
        return { at: match.index, is: { kind: failed, ...attributeIn(match) } as const };
      }
      const is = value === undefined ? null : { kind: "default" as const, value };
      return { at: match.index, is: is && { ...is, ...attributeIn(match) } };
    }),
    ...(use.isBeforeRun ? [] : lines(PRINTED_ATTRIBUTE, printed)),
    ...lines(COUNTED_ATTRIBUTE, failed),
    ...lines(ATTRIBUTE_COUNTED_LAST, failed),
    ...lines(ATTRIBUTE_QUESTION, "no"),
  ];
}

/** Which attribute of which entity. */
function attributeIn(match: RegExpExecArray): { entityId: string; attribute: string } {
  const [, , entityId = "", single, double] = match;

  return { entityId, attribute: unquotedText(single ?? double ?? "") };
}

/** A number read with or without a default; null for a default that is no plain number. */
function numberRead(match: RegExpExecArray, { isBeforeRun }: OutageUse): FormulaOutage | null {
  const written = match[3] ?? "";
  if (written.trim() === "") {
    return { kind: isBeforeRun ? "noStart" : "stops", entityId: match[2] ?? "" };
  }

  const value = PLAIN_DEFAULT.exec(written)?.[1];
  return value === undefined ? null : { kind: "default", value };
}
