// Copied from core/blueprints/conditional.ts by scripts/sync-core.mjs. Edit it there and run the script.
import type { DryRunClock, DryRunQuestion, DryRunState } from "../dryrun/dryrunFormat";
import { runDryRun } from "../dryrun/runDryRun";
import { isJinjaName } from "./formulas";
import { isRecord, isTemplate, own, type Raw } from "./tree";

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

const ENTITY_ID = /^[a-z0-9_]+\.[a-z0-9_]+$/;

/** One HA condition as a Jinja test; null for kinds HomeAce does not write. */
function conditionText(condition: Raw): string | null {
  const kind = own(condition, "condition");
  if (kind === "state") return stateText(condition);
  if (kind === "numeric_state") return numberText(condition);
  if (kind === "template") return templateText(own(condition, "value_template"));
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
  const limit = (value: unknown): string | null =>
    typeof value === "number"
      ? String(value)
      : typeof value === "string" && ENTITY_ID.test(value)
        ? `states('${value}') | float(0)`
        : null;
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
