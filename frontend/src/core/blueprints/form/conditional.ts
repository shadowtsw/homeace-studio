// Copied from core/blueprints/form/conditional.ts by scripts/sync-core.mjs. Edit it there and run the script.
import type { DryRunClock, DryRunQuestion, DryRunState } from "../../dryrun/dryrunFormat";
import { runDryRun } from "../../dryrun/runDryRun";
import { ENTITY_ID } from "../../entityId";
import { isJinjaName } from "../import/formulas";
import { isRecord, isTemplate, own, type Raw } from "../import/tree";

/**
 * "Je nachdem" (scene D1): a value that depends on rows of conditions, the first row that fits wins,
 * otherwise the last value. HomeAce writes it as one formula HA renders (probe15 on 2026.12.0b3: the
 * short form `{{ 17 if not home else (19 if night else 21) }}` gave the right value in every case,
 * also with blueprint inputs through the variable bridge). Only offered where a formula works
 * (`valueModes.ts`). "Ausprobieren" runs the same rows through the dry run.
 */

/** A value of a row: a fixed one, or an ingredient read by its variable. */
export type ConditionalValue = { fixed: string | number | boolean } | { variable: string };

export type ConditionalRow = {
  /** HA conditions, all must pass (and). */
  conditions: Raw[];
  value: ConditionalValue;
};

export type Conditional = { rows: ConditionalRow[]; otherwise: ConditionalValue };

export const CONDITIONAL_PROBLEM = {
  /** A condition kind HomeAce cannot write as a formula (device, zone, sun …). */
  unsupportedCondition: "unsupportedCondition",
  /** A variable name that is no Jinja name. */
  badVariable: "badVariable",
  /** No rows. */
  noRows: "noRows",
} as const;
export type ConditionalProblem = (typeof CONDITIONAL_PROBLEM)[keyof typeof CONDITIONAL_PROBLEM];

export type ConditionalFormula =
  { isOk: true; template: string } | { isOk: false; problem: ConditionalProblem; row?: number };

/**
 * The formula for "Je nachdem": rows in order, the first that fits wins.
 *
 * @example conditionalFormula({ rows: [{ conditions: [notHome], value: { fixed: 17 } }], otherwise: { fixed: 21 } })
 *   // { isOk: true, template: "{{ 17 if not is_state('person.anna', 'home') else 21 }}" }
 */
export function conditionalFormula({ rows, otherwise }: Conditional): ConditionalFormula {
  if (rows.length === 0) return { isOk: false, problem: CONDITIONAL_PROBLEM.noRows };

  let expression = valueText(otherwise);
  if (expression === null) return { isOk: false, problem: CONDITIONAL_PROBLEM.badVariable };
  const lastFirst = rows.map((row, index) => ({ row, index })).reverse();
  for (const { row, index } of lastFirst) {
    const value = valueText(row.value);
    if (value === null)
      return { isOk: false, problem: CONDITIONAL_PROBLEM.badVariable, row: index };
    const parts = row.conditions.map(conditionText);
    if (parts.some((part) => part === null))
      return { isOk: false, problem: CONDITIONAL_PROBLEM.unsupportedCondition, row: index };
    const test =
      parts.length === 0 ? "true" : parts.map((part) => `(${part as string})`).join(" and ");
    expression =
      index === rows.length - 1
        ? `${value} if ${test} else ${expression}`
        : `${value} if ${test} else (${expression})`;
  }
  return { isOk: true, template: `{{ ${expression} }}` };
}

function valueText(value: ConditionalValue): string | null {
  if ("variable" in value) return isJinjaName(value.variable) ? value.variable : null;
  return literal(value.fixed);
}

/** A value as Jinja writes it: numbers and booleans as they are, texts in single quotes. */
function literal(value: string | number | boolean): string {
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "0";
  if (typeof value === "boolean") return value ? "true" : "false";
  return `'${value.replace(/\\/g, "\\\\").replace(/'/g, "\\'").replace(/\n/g, "\\n")}'`;
}

/** One HA condition as a Jinja test; null for kinds HomeAce does not write. */
function conditionText(condition: Raw): string | null {
  const kind = own(condition, "condition");
  if (kind === "state") return stateText(condition);
  if (kind === "numeric_state") return numberText(condition);
  if (kind === "template") return templateText(own(condition, "value_template"));
  if (kind === "time") return timeText(condition);
  if (kind === "and" || kind === "or" || kind === "not") {
    const inner = own(condition, "conditions");
    const list = Array.isArray(inner) ? inner.filter(isRecord).map(conditionText) : [];
    if (list.length === 0 || list.some((part) => part === null)) return null;
    const joined = list.map((part) => `(${part as string})`).join(kind === "or" ? " or " : " and ");
    return kind === "not"
      ? `not (${list.map((part) => `(${part as string})`).join(" or ")})`
      : joined;
  }
  return null;
}

function entityText(value: unknown): string | null {
  if (typeof value === "string" && ENTITY_ID.test(value)) return `'${value}'`;
  if (typeof value === "string" && isJinjaName(value)) return value;
  return null;
}

function stateText(condition: Raw): string | null {
  const entity = entityText(own(condition, "entity_id"));
  const state = own(condition, "state");
  const states = (Array.isArray(state) ? state : [state]).filter(
    (item): item is string => typeof item === "string",
  );
  if (
    !entity ||
    states.length === 0 ||
    own(condition, "attribute") !== undefined ||
    own(condition, "for") !== undefined
  )
    return null;
  return states.map((item) => `is_state(${entity}, ${literal(item)})`).join(" or ");
}

function numberText(condition: Raw): string | null {
  const entity = entityText(own(condition, "entity_id"));
  if (
    !entity ||
    own(condition, "attribute") !== undefined ||
    own(condition, "value_template") !== undefined
  )
    return null;
  const limit = (value: unknown): string | null => {
    if (typeof value === "number") return String(value);
    if (typeof value === "string" && ENTITY_ID.test(value)) return `states('${value}') | float(0)`;
    return null;
  };
  const parts: string[] = [];
  for (const [key, sign] of [
    ["above", ">"],
    ["below", "<"],
  ] as const) {
    const raw = own(condition, key);
    if (raw === undefined) continue;
    const text = limit(raw);
    if (text === null) return null;
    parts.push(`states(${entity}) | float(0) ${sign} ${text}`);
  }
  return parts.length > 0 ? parts.join(" and ") : null;
}

function templateText(value: unknown): string | null {
  if (!isTemplate(value)) return null;
  const inner = /^\s*\{\{([\s\S]*)\}\}\s*$/.exec(value);
  return inner && !/\{\{|\{%/.test(inner[1] ?? "") ? (inner[1] ?? "").trim() : null;
}

/** "HH:MM" or "HH:MM:SS" → "HH:MM:SS"; null for anything else. */
function clockText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const match = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/.exec(value);
  return match ? `${match[1]}:${match[2]}:${match[3] ?? "00"}` : null;
}

const NOW_CLOCK = "now().strftime('%H:%M:%S')";

/**
 * A time span like HA's time condition: `after` counts, `before` not; `after` later than `before`
 * runs over midnight. Only fixed times, no weekdays.
 */
function timeText(condition: Raw): string | null {
  const after = clockText(own(condition, "after"));
  const before = clockText(own(condition, "before"));
  const extra = Object.keys(condition).filter(
    (key) => !["condition", "after", "before"].includes(key),
  );
  if (!after || !before || extra.length > 0) return null;
  const join = after < before ? "and" : "or";
  return `${NOW_CLOCK} >= '${after}' ${join} ${NOW_CLOCK} < '${before}'`;
}

// ---- The rows of the dialog: five kinds of condition as sentences --------------------------------

/**
 * What the dialog offers (owner 01.12., D1 point 2): someone home or not, sun up or down, something
 * on or off, a number above or below, a span of the day. Every kind is an HA condition, so the dry
 * run checks it the way HA would.
 */
export const SIMPLE_KIND = {
  presence: "presence",
  sun: "sun",
  onOff: "onOff",
  number: "number",
  time: "time",
} as const;
export type SimpleKind = (typeof SIMPLE_KIND)[keyof typeof SIMPLE_KIND];

export type SimpleCondition =
  | { kind: typeof SIMPLE_KIND.presence; isSomeone: boolean }
  | { kind: typeof SIMPLE_KIND.sun; isDown: boolean }
  | { kind: typeof SIMPLE_KIND.onOff; entityId: string; isOn: boolean }
  | { kind: typeof SIMPLE_KIND.number; entityId: string; isAbove: boolean; limit: number }
  | { kind: typeof SIMPLE_KIND.time; from: string; to: string };

export type SimpleValue = string | number | boolean;
export type SimpleRow = { conditions: SimpleCondition[]; value: SimpleValue };
export type SimpleConditional = { rows: SimpleRow[]; otherwise: SimpleValue };

/** Someone is home when HA's home zone counts at least one person (its state is the count). */
export const HOME_ZONE = "zone.home";
export const SUN = "sun.sun";
export const SUN_DOWN = "below_horizon";
export const SUN_UP = "above_horizon";

/** The HA condition a sentence stands for. */
export function haCondition(condition: SimpleCondition): Raw {
  switch (condition.kind) {
    case SIMPLE_KIND.presence:
      return condition.isSomeone
        ? { condition: "numeric_state", entity_id: HOME_ZONE, above: 0 }
        : { condition: "numeric_state", entity_id: HOME_ZONE, below: 1 };
    case SIMPLE_KIND.sun:
      return { condition: "state", entity_id: SUN, state: condition.isDown ? SUN_DOWN : SUN_UP };
    case SIMPLE_KIND.onOff:
      return {
        condition: "state",
        entity_id: condition.entityId,
        state: condition.isOn ? "on" : "off",
      };
    case SIMPLE_KIND.number:
      return condition.isAbove
        ? { condition: "numeric_state", entity_id: condition.entityId, above: condition.limit }
        : { condition: "numeric_state", entity_id: condition.entityId, below: condition.limit };
    case SIMPLE_KIND.time:
      return { condition: "time", after: condition.from, before: condition.to };
  }
}

/** The dialog's rows as HA conditions with fixed values. */
export function toConditional({ rows, otherwise }: SimpleConditional): Conditional {
  return {
    rows: rows.map((row) => ({
      conditions: row.conditions.map(haCondition),
      value: { fixed: row.value },
    })),
    otherwise: { fixed: otherwise },
  };
}

/** The formula for the dialog's rows. */
export function simpleFormula(simple: SimpleConditional): ConditionalFormula {
  return conditionalFormula(toConditional(simple));
}

/** Most rows and conditions a formula read back may have; more is not one HomeAce wrote. */
const MAX_ROWS = 50;
const MAX_TEMPLATE = 20_000;

/**
 * The dialog's rows again from a formula HomeAce wrote, so a finished value opens as rows (D1
 * point 5). Anything else, also a formula changed by hand, stays "Formel": only what gives back
 * exactly the same text is taken.
 *
 * @example readSimpleConditional("{{ 17 if (states('zone.home') | float(0) < 1) else 21 }}")
 *   // { rows: [{ conditions: [{ kind: "presence", isSomeone: false }], value: 17 }], otherwise: 21 }
 */
export function readSimpleConditional(value: unknown): SimpleConditional | null {
  if (typeof value !== "string" || value.length > MAX_TEMPLATE) return null;
  const inner = /^\{\{ ([\s\S]*) \}\}$/.exec(value)?.[1];
  if (inner === undefined) return null;

  const rows: SimpleRow[] = [];
  let rest = inner;
  for (;;) {
    const parts = splitIfElse(rest);
    if (!parts) break;
    const rowValue = readLiteral(parts.value);
    const conditions = readTest(parts.test);
    if (rowValue === null || !conditions || rows.length >= MAX_ROWS) return null;
    rows.push({ conditions, value: rowValue });
    rest = unwrap(parts.rest);
  }
  const otherwise = readLiteral(rest);
  if (rows.length === 0 || otherwise === null) return null;

  const simple = { rows, otherwise };
  const written = simpleFormula(simple);
  return written.isOk && written.template === value ? simple : null;
}

/** Splits `text` at `separator` where it is outside quotes and brackets. */
function splitTop(text: string, separator: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote = false;
  let start = 0;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (quote) {
      if (char === "\\") index++;
      else if (char === "'") quote = false;
      continue;
    }
    if (char === "'") quote = true;
    else if (char === "(") depth++;
    else if (char === ")") depth--;
    else if (depth === 0 && text.startsWith(separator, index)) {
      parts.push(text.slice(start, index));
      start = index + separator.length;
      index += separator.length - 1;
    }
  }
  parts.push(text.slice(start));
  return parts;
}

/** `value if test else rest`, split where the words stand outside quotes and brackets. */
function splitIfElse(text: string): { value: string; test: string; rest: string } | null {
  const [value, ...afterIf] = splitTop(text, " if ");
  if (value === undefined || afterIf.length === 0) return null;
  const [test, ...afterElse] = splitTop(afterIf.join(" if "), " else ");
  if (test === undefined || afterElse.length === 0) return null;
  return { value, test, rest: afterElse.join(" else ") };
}

/** `(inner)` → `inner` when the brackets hold the whole text. */
function unwrap(text: string): string {
  if (!text.startsWith("(") || !text.endsWith(")")) return text;
  const inner = text.slice(1, -1);
  return balanced(inner) ? inner : text;
}

function balanced(text: string): boolean {
  let depth = 0;
  let quote = false;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (quote) {
      if (char === "\\") index++;
      else if (char === "'") quote = false;
      continue;
    }
    if (char === "'") quote = true;
    else if (char === "(") depth++;
    else if (char === ")" && --depth < 0) return false;
  }
  return depth === 0 && !quote;
}

function readLiteral(text: string): SimpleValue | null {
  if (text === "true") return true;
  if (text === "false") return false;
  if (/^-?\d+(?:\.\d+)?$/.test(text)) return Number(text);
  const quoted = /^'((?:[^'\\]|\\.)*)'$/.exec(text)?.[1];
  if (quoted === undefined) return null;
  return quoted.replace(/\\(.)/g, (_, char: string) => (char === "n" ? "\n" : char));
}

const ID = "([a-z0-9_]+\\.[a-z0-9_]+)";
const NUMBER = "(-?\\d+(?:\\.\\d+)?)";
const CLOCK = "(\\d\\d:\\d\\d:\\d\\d)";
const NOW = "now\\(\\)\\.strftime\\('%H:%M:%S'\\)";
const PRESENCE_TEST = /^states\('zone\.home'\) \| float\(0\) (?:> 0|< 1)$/;
const STATE_TEST = new RegExp(`^is_state\\('${ID}', '(on|off|below_horizon|above_horizon)'\\)$`);
const NUMBER_TEST = new RegExp(`^states\\('${ID}'\\) \\| float\\(0\\) (>|<) ${NUMBER}$`);
const TIME_TEST = new RegExp(`^${NOW} >= '${CLOCK}' (and|or) ${NOW} < '${CLOCK}'$`);

/** `(a) and (b)` → the sentences, or null when one is not a kind of the dialog. */
function readTest(test: string): SimpleCondition[] | null {
  if (test === "true") return [];
  const conditions: SimpleCondition[] = [];
  for (const part of splitTop(test, " and ")) {
    if (!part.startsWith("(") || !part.endsWith(")")) return null;
    const condition = readCondition(part.slice(1, -1));
    if (!condition) return null;
    conditions.push(condition);
  }
  return conditions;
}

function readCondition(text: string): SimpleCondition | null {
  if (PRESENCE_TEST.test(text)) {
    return { kind: SIMPLE_KIND.presence, isSomeone: text.endsWith("> 0") };
  }
  const state = STATE_TEST.exec(text);
  if (state) {
    const [, entityId = "", value = ""] = state;
    if (entityId === SUN) return { kind: SIMPLE_KIND.sun, isDown: value === SUN_DOWN };
    return value === "on" || value === "off"
      ? { kind: SIMPLE_KIND.onOff, entityId, isOn: value === "on" }
      : null;
  }
  const number = NUMBER_TEST.exec(text);
  if (number) {
    const [, entityId = "", sign, limit = ""] = number;
    return { kind: SIMPLE_KIND.number, entityId, isAbove: sign === ">", limit: Number(limit) };
  }
  const time = TIME_TEST.exec(text);
  if (time) {
    const [, from = "", , to = ""] = time;
    return { kind: SIMPLE_KIND.time, from: from.slice(0, 5), to: to.slice(0, 5) };
  }
  return null;
}

// ---- "Ausprobieren" ----------------------------------------------------------------------------

export type TryOutResult = {
  /** The row that wins (counted from 0), or -1 for "otherwise". */
  row: number;
  /** Conditions the dry run could not work out (templates, sun, …); it assumed "passes". */
  questions: DryRunQuestion[];
};

/**
 * Which row wins with these states, worked out by the dry run: the rows become a `choose` with HA's
 * own rule (the first option whose conditions pass). Answers given by id (the dry run's question
 * ids, e.g. "sequence.0.choose.1.conditions.0") win over the assumption.
 */
export function tryOutConditional({
  conditional,
  states,
  clock,
  answers,
}: {
  conditional: Conditional;
  states: Record<string, DryRunState>;
  clock?: DryRunClock;
  answers?: Record<string, boolean>;
}): TryOutResult {
  const options = conditional.rows.map((row, index) => ({
    conditions: row.conditions,
    sequence: [{ event: "homeace_row", event_data: { row: index } }],
  }));
  const config = {
    sequence: [{ choose: options, default: [{ event: "homeace_row", event_data: { row: -1 } }] }],
  };
  const result = runDryRun({
    config,
    states,
    trigger: { kind: "manual", withConditions: true },
    ...(clock ? { clock } : {}),
    ...(answers ? { answers } : {}),
  });

  const call = result.calls.find((item) => item.name === "homeace_row");
  const row =
    isRecord(call?.data) && typeof own(call.data, "row") === "number"
      ? (own(call.data, "row") as number)
      : -1;
  return { row, questions: result.questions };
}
