import { variablesIn } from "../core/blueprints/import/formulas";
import { isRecord, own, type Raw } from "../core/blueprints/import/tree";
import type { Recipe } from "../core/blueprints/recipe/recipe";
import { isPyBoolean, isPyTrue } from "./py-values";
import { definedIn, failsOn, isRead, isStraight } from "./trigger-name-uses";

/**
 * Trigger kinds whose `value_template` HA renders with the trigger variables only. Other kinds bring
 * names of their own (`value_json` of MQTT …), so they are left alone.
 */
const FORMULA_TRIGGERS = new Set(["template", "numeric_state"]);
/** Names HA gives such a formula itself: `this` always, `state` in numeric_state, `trigger` in `for`. */
const GIVEN = new Set(["this", "state", "trigger"]);
/** At most this many formulas of one blueprint are asked about. */
export const MAX_NAME_RENDERS = 10;
/** Jinja's tests: `x is defined`, `x is not number` read no variable `defined`. */
const TEST_NAME = /\bis\s+(?:not\s+)?([A-Za-z_][A-Za-z0-9_]*)/g;

/** A trigger's formula reads a name HA does not know there (0.17.3, Fund 86). */
export type UnknownName = {
  name: string;
  /** Where the trigger stands: "triggers.0". */
  path: string;
  /** Its kind: "template", "numeric_state". */
  kind: string;
};

/**
 * One that does not stop saving (0.17.3, Fund 101): HA counts it as empty there (`fails` false), or
 * the formula only gets there in some states of the home (`fails` true: then the trigger fails).
 */
export type NameHint = UnknownName & { fails: boolean };

/** What the names of a blueprint's trigger formulas mean for saving it. */
export type NameCheck = {
  /** One that makes the trigger fail whatever the home's state: saving is refused (Fund 86). */
  unknownName: UnknownName | null;
  /** The others: said before saving, never refused (Fund 101). */
  nameHints: NameHint[];
};

/** A formula to ask HA about: the names it may not know, with placeholders for the known ones. */
export type NameQuestion = Omit<UnknownName, "name"> & {
  template: string;
  candidates: string[];
  variables: Raw;
};

/**
 * HA renders a trigger's formula before `variables` exist: it knows the trigger variables, `this`
 * and its own functions, nothing else (0.17.3, Fund 86). The names here are only candidates: names
 * the formula reads as a value and does not define itself; HA says which of them it does not know.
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
    const defined = definedIn(template);
    const candidates = variablesIn(template).filter(
      (name) =>
        !GIVEN.has(name) &&
        !tests.has(name) &&
        !defined.has(name) &&
        !Object.hasOwn(variables, name) &&
        isRead(template, name),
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

/**
 * The names HA does not know (`unknown`), judged by the formula's text alone (0.17.3, Fund 101): a
 * name the formula compares, computes with or reads into, in a formula without `and`, `or`, `if`
 * or a loop, fails every time, so saving is refused. Every other one is a hint: HA counts it as
 * empty, or the formula only gets there in some states. Never today's states: whether saving is
 * allowed does not depend on them (owner 21.12.2026).
 */
export function judgeNames(question: NameQuestion, unknown: readonly string[]): NameCheck {
  const { template, path, kind } = question;
  const straight = isStraight(template);
  let unknownName: UnknownName | null = null;
  const nameHints: NameHint[] = [];
  for (const name of question.candidates.filter((candidate) => unknown.includes(candidate))) {
    const fails = failsOn(template, name);
    if (straight && fails && !unknownName) unknownName = { name, path, kind };
    else nameHints.push({ name, path, kind, fails });
  }
  return { unknownName, nameHints };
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
