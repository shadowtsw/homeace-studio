// Copied from core/blueprints/import/formulas.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { INPUT_TAG } from "./blueprintFormat";
import { copyTree, inputRef, isInputRef, own, type Raw } from "./tree";
import {
  insertVariables,
  VARIABLE_LISTS,
  variablesOf,
  type VariableList,
  type VariableOrder,
} from "./variableOrder";

/**
 * Formulas (Jinja templates) and inputs. HA refuses an automation from a blueprint that writes
 * `!input` straight into `{{ … }}` ("invalid template", probe14 on 2026.12.0b3); the input has to be
 * bound to a variable first (`variables:`, in a template trigger `trigger_variables:`), and the
 * formula reads the variable. HomeAce writes that bridge itself and reads it back as the input.
 */

const JINJA_PART = /\{\{([\s\S]*?)\}\}|\{%([\s\S]*?)%\}/g;
const STRING_LITERAL = /'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"/g;
const NAME = /[A-Za-z_][A-Za-z0-9_]*/g;
/** Jinja's own words and the literals HA knows; never a variable. */
const JINJA_WORDS = new Set([
  "and",
  "or",
  "not",
  "in",
  "is",
  "if",
  "else",
  "elif",
  "endif",
  "for",
  "endfor",
  "set",
  "endset",
  "true",
  "false",
  "none",
  "True",
  "False",
  "None",
  "macro",
  "endmacro",
  "import",
  "from",
  "as",
  "with",
  "endwith",
  "filter",
  "endfilter",
  "recursive",
  "loop",
  "break",
  "continue",
  "do",
]);

/** The code parts of a template: what stands inside `{{ }}` and `{% %}`. */
function codeParts(template: string): string[] {
  return [...template.matchAll(JINJA_PART)].map((match) => match[1] ?? match[2] ?? "");
}

/** The code parts with every text blanked out (same length): a name in quotes is no name. */
export function codeWithoutStrings(template: string): string[] {
  return codeParts(template).map((code) =>
    code.replace(STRING_LITERAL, (literal) => " ".repeat(literal.length)),
  );
}

/**
 * The names a template reads as variables: not inside strings, not after a dot (attributes), not
 * after `|` (filters), not called as a function, not Jinja's own words.
 *
 * @example variablesIn("{{ states(sensor) | float(0) < dark }}") // ["sensor", "dark"]
 */
export function variablesIn(template: string): string[] {
  const names = new Set<string>();
  for (const code of codeParts(template)) {
    const withoutStrings = code.replace(STRING_LITERAL, (literal) => " ".repeat(literal.length));
    for (const match of withoutStrings.matchAll(NAME)) {
      const name = match[0];
      const start = match.index ?? 0;
      const before = withoutStrings.slice(0, start).trimEnd().at(-1);
      const after = withoutStrings.slice(start + name.length).trimStart()[0];
      const isAttributeOrFilter = before === "." || before === "|";
      if (isAttributeOrFilter || after === "(" || JINJA_WORDS.has(name)) continue;
      names.add(name);
    }
  }
  return [...names];
}

/** A name HA's templates can read as a variable. */
export function isJinjaName(name: string): boolean {
  return /^[A-Za-z_][A-Za-z0-9_]*$/.test(name) && !JINJA_WORDS.has(name);
}

/**
 * Puts a variable where a formula names an entity in quotes: `states('sensor.lux')` →
 * `states(lux)`. Only inside `{{ }}` / `{% %}`; text outside stays.
 *
 * @returns The new template and how often it replaced; 0 when the entity is not quoted there.
 */
export function useVariableForEntity({
  template,
  entityId,
  variable,
}: {
  template: string;
  entityId: string;
  variable: string;
}): { template: string; count: number } {
  let count = 0;
  const quoted = new RegExp(`'${escape(entityId)}'|"${escape(entityId)}"`, "g");
  const next = template.replace(JINJA_PART, (part) =>
    part.replace(quoted, () => {
      count += 1;
      return variable;
    }),
  );
  return { template: next, count };
}

const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export type Bridge = {
  variable: string;
  input: string;
  /** For template triggers: HA renders them before `variables` exist. */
  isTriggerVariable?: boolean;
};

/**
 * Adds the bridges to the body: `variables: { lux: !input lux }`, where `order` has them, else first
 * in their list, because a variable that uses another one must come after it (probe15: the other
 * order renders 0). A bridge already there stays where it is; other variables keep their order.
 */
export function addBridges({
  body,
  bridges,
  order = {},
}: {
  body: Raw;
  bridges: Bridge[];
  order?: VariableOrder;
}): Raw {
  const result: Raw = { ...body };
  for (const list of VARIABLE_LISTS) {
    const wanted = bridges.filter((bridge) => listOf(bridge) === list);
    if (wanted.length === 0) continue;

    const existing = variablesOf(body, list);
    const added: Raw = {};
    for (const bridge of wanted) {
      const current = own(existing, bridge.variable);
      if (isInputRef(current) && current[INPUT_TAG] === bridge.input) continue;
      added[bridge.variable] = inputRef(bridge.input);
    }
    result[list] = insertVariables({ existing, added, names: order[list] });
  }
  return withVariablesFirst(result);
}

/** The list of variables a bridge stands in. */
export function listOf({ isTriggerVariable }: Pick<Bridge, "isTriggerVariable">): VariableList {
  return isTriggerVariable === true ? "trigger_variables" : "variables";
}

/** HA reads the keys in any order; written blueprints put the variables before the steps. */
function withVariablesFirst(body: Raw): Raw {
  const front = [
    "alias",
    "description",
    "mode",
    "max",
    "max_exceeded",
    "icon",
    "fields",
    "trigger_variables",
    "variables",
  ];
  const ordered: Raw = {};
  for (const key of front) if (key in body) ordered[key] = body[key];
  for (const key of Object.keys(body)) if (!(key in ordered)) ordered[key] = body[key];
  return ordered;
}

/**
 * Bridges in a body: variables whose value is exactly one input. Only the top level, the places
 * HomeAce writes them; a bridge inside a step stays a normal step.
 */
export function bridgesIn(body: Raw): Bridge[] {
  const bridges: Bridge[] = [];
  for (const list of VARIABLE_LISTS) {
    for (const [variable, value] of Object.entries(variablesOf(body, list))) {
      if (!isInputRef(value)) continue;
      bridges.push({
        variable,
        input: value[INPUT_TAG],
        ...(list === "trigger_variables" ? { isTriggerVariable: true } : {}),
      });
    }
  }
  return bridges;
}

/** The flow without the variables that only bind one input; an emptied `variables` goes away. */
export function withoutBridges(body: Raw): Raw {
  const flow = copyTree(body);
  for (const list of VARIABLE_LISTS) {
    const variables = variablesOf(flow, list);
    const names = Object.keys(variables);
    if (names.length === 0) continue;
    const kept = names.filter((name) => !isInputRef(variables[name]));
    if (kept.length === 0) delete flow[list];
    else flow[list] = Object.fromEntries(kept.map((name) => [name, variables[name]]));
  }
  return flow;
}
