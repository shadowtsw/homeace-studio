import { variablesIn } from "../core/blueprints/import/formulas";
import { isRecord, own, type Raw } from "../core/blueprints/import/tree";
import type { Recipe } from "../core/blueprints/recipe/recipe";
import { isPyBoolean, isPyTrue } from "./py-values";

/**
 * Trigger kinds whose `value_template` HA renders with the trigger variables only. Other kinds bring
 * names of their own (`value_json` of MQTT …), so they are left alone.
 */
const FORMULA_TRIGGERS = new Set(["template", "numeric_state"]);
/** Names HA gives such a formula itself: `this` always, `state` in numeric_state, `trigger` in `for`. */
const GIVEN = new Set(["this", "state", "trigger"]);
/** At most this many formulas of one blueprint are rendered. */
export const MAX_NAME_RENDERS = 10;
/** Jinja's tests: `x is defined`, `x is not number` read no variable `defined`. */
const TEST_NAME = /\bis\s+(?:not\s+)?([A-Za-z_][A-Za-z0-9_]*)/g;
/** HA's strict render: "UndefinedError: 'nobody_knows' is undefined". */
const UNDEFINED = /'([A-Za-z_][A-Za-z0-9_]*)' is undefined/;

/** A trigger's formula reads a name HA does not know there (0.17.3, Fund 86). */
export type UnknownName = {
  name: string;
  /** Where the trigger stands: "triggers.0". */
  path: string;
  /** Its kind: "template", "numeric_state". */
  kind: string;
};

/** A formula to ask HA about: the names it may not know, with placeholders for the known ones. */
export type NameQuestion = Omit<UnknownName, "name"> & {
  template: string;
  candidates: string[];
  variables: Raw;
};

/**
 * HA renders a trigger's formula before `variables` exist: it knows the trigger variables, `this`
 * and its own functions, nothing else. A name the formula reads that is none of them makes the
 * automation never start, and HA only logs it (0.17.3, Fund 86). The names here are only candidates
 * (`variablesIn` also lists `{% set %}` names and tests); only HA's strict render decides.
 */
export function nameQuestions(recipe: Recipe): NameQuestion[] {
  const key = own(recipe.flow, "triggers") === undefined ? "trigger" : "triggers";
  const triggers = own(recipe.flow, key);
  if (!Array.isArray(triggers)) return [];

  const variables = knownVariables(recipe);
  const questions: NameQuestion[] = [];
  triggers.forEach((trigger: unknown, index) => {
    if (!isRecord(trigger) || !isSetUp(trigger)) return;
    const kind = own(trigger, "trigger") ?? own(trigger, "platform");
    const template = own(trigger, "value_template");
    if (typeof kind !== "string" || !FORMULA_TRIGGERS.has(kind)) return;
    if (typeof template !== "string") return;
    const tests = new Set([...template.matchAll(TEST_NAME)].map((match) => match[1]));
    const candidates = variablesIn(template).filter(
      (name) => !GIVEN.has(name) && !tests.has(name) && !Object.hasOwn(variables, name),
    );
    if (candidates.length === 0) return;
    questions.push({ path: `${key}.${index}`, kind, template, candidates, variables });
  });
  return questions.slice(0, MAX_NAME_RENDERS);
}

/**
 * Whether HA sets the trigger up (0.17.3, Fund 100): `async_initialize_triggers` skips one whose
 * `enabled` is false. A formula or an ingredient there is decided per automation, so such a
 * trigger is not asked about either: rather miss a check than hold back what HA runs.
 */
function isSetUp(trigger: Raw): boolean {
  const enabled = own(trigger, "enabled");
  return enabled === undefined || (isPyBoolean(enabled) && isPyTrue(enabled));
}

/** The name HA's error says it does not know, when it is one the formula reads; else null. */
export function unknownOf(question: NameQuestion, error: string | null): UnknownName | null {
  const name = error?.match(UNDEFINED)?.[1];
  if (name === undefined || !question.candidates.includes(name)) return null;
  return { name, path: question.path, kind: question.kind };
}

/**
 * What a trigger's formula can read, with a value to render it by: the trigger variables of the
 * flow, and every ingredient's variable (`withTriggerBridges` moves one a trigger reads there).
 */
function knownVariables({ flow, ingredients }: Recipe): Raw {
  const known: Raw = {};
  const early = own(flow, "trigger_variables");
  if (isRecord(early)) for (const name of Object.keys(early)) known[name] = null;
  for (const { bridges, default: value } of ingredients) {
    for (const { variable } of bridges ?? []) known[variable] = value ?? null;
  }
  return known;
}
