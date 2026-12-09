import type { HaState } from "../../ha/ha.types";

/**
 * `render_template` in the demo: a small reader for simple formulas, without `eval`. It knows what
 * the formula window writes and what simple templates use: `states`, `is_state`, `state_attr`,
 * `has_value`, numbers, texts, `+ - * /`, comparisons, `and` / `or` / `not`, brackets and the
 * filters `float`, `int`, `round`, `abs`, `default`. Anything else (`{% … %}`, other functions)
 * answers with an error, as HA does for what it cannot read. The real HA renders everything.
 */
export const DEMO_TEMPLATE_LIMIT_ERROR =
  "The demo works out simple formulas only (states, is_state, numbers, + - * /, comparisons).";

/** The longest formula the demo reads; the endpoint allows more, the demo has no need. */
const MAX_DEMO_LENGTH = 2000;
/** Deeper brackets than this are no simple formula. */
const MAX_DEPTH = 30;

type Value = string | number | boolean | null;
type Token = { kind: "number" | "string" | "name" | "op"; text: string };

class DemoTemplateError extends Error {}

const TOKEN =
  /\s*(?:(\d+(?:\.\d+)?)|'([^']*)'|"([^"]*)"|([A-Za-z_][A-Za-z0-9_]*)|(==|!=|<=|>=|[-+*/<>|(),]))/y;

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < source.length) {
    if (/^\s*$/.test(source.slice(TOKEN.lastIndex))) break;
    const start = TOKEN.lastIndex;
    const match = TOKEN.exec(source);
    if (!match || TOKEN.lastIndex === start) throw new DemoTemplateError(DEMO_TEMPLATE_LIMIT_ERROR);
    const [, number, single, double, name, op] = match;
    if (number !== undefined) tokens.push({ kind: "number", text: number });
    else if (single !== undefined || double !== undefined)
      tokens.push({ kind: "string", text: single ?? double ?? "" });
    else if (name !== undefined) tokens.push({ kind: "name", text: name });
    else tokens.push({ kind: "op", text: op ?? "" });
  }
  return tokens;
}

const asNumber = (value: Value, filter: string): number => {
  const number = typeof value === "number" ? value : Number(value);
  if (value === null || value === "" || typeof value === "boolean" || Number.isNaN(number)) {
    throw new DemoTemplateError(
      `ValueError: Template error: ${filter} got invalid input '${String(value)}' when rendering template, but no default was specified`,
    );
  }
  return number;
};

/** Reads one expression; `entities` collects what it read, like HA's listeners. */
class Reader {
  private index = 0;
  private depth = 0;

  constructor(
    private readonly tokens: Token[],
    private readonly states: ReadonlyMap<string, HaState>,
    private readonly entities: Set<string>,
  ) {}

  read(): Value {
    const value = this.or();
    if (this.index < this.tokens.length) throw new DemoTemplateError(DEMO_TEMPLATE_LIMIT_ERROR);
    return value;
  }

  private peek(): Token | undefined {
    return this.tokens[this.index];
  }

  private take(text?: string): Token {
    const token = this.tokens[this.index];
    if (!token || (text !== undefined && token.text !== text))
      throw new DemoTemplateError(DEMO_TEMPLATE_LIMIT_ERROR);
    this.index += 1;
    return token;
  }

  private isNext(text: string): boolean {
    const token = this.peek();
    return token !== undefined && token.kind !== "string" && token.text === text;
  }

  private or(): Value {
    let value = this.and();
    while (this.isNext("or")) {
      this.take();
      const right = this.and();
      value = Boolean(value) || Boolean(right);
    }
    return value;
  }

  private and(): Value {
    let value = this.not();
    while (this.isNext("and")) {
      this.take();
      const right = this.not();
      value = Boolean(value) && Boolean(right);
    }
    return value;
  }

  private not(): Value {
    if (this.isNext("not")) {
      this.take();
      return !this.not();
    }
    return this.compare();
  }

  private compare(): Value {
    const left = this.add();
    const op = this.peek();
    if (!op || op.kind !== "op" || !["==", "!=", "<", ">", "<=", ">="].includes(op.text))
      return left;
    this.take();
    const right = this.add();
    if (op.text === "==") return left === right;
    if (op.text === "!=") return left !== right;
    const [a, b] = [asNumber(left, "compare"), asNumber(right, "compare")];
    if (op.text === "<") return a < b;
    if (op.text === ">") return a > b;
    if (op.text === "<=") return a <= b;
    return a >= b;
  }

  private add(): Value {
    let value = this.multiply();
    while (this.isNext("+") || this.isNext("-")) {
      const op = this.take().text;
      const right = this.multiply();
      if (op === "+" && (typeof value === "string" || typeof right === "string"))
        throw new DemoTemplateError(DEMO_TEMPLATE_LIMIT_ERROR);
      value =
        op === "+"
          ? asNumber(value, "add") + asNumber(right, "add")
          : asNumber(value, "subtract") - asNumber(right, "subtract");
    }
    return value;
  }

  private multiply(): Value {
    let value = this.unary();
    while (this.isNext("*") || this.isNext("/")) {
      const op = this.take().text;
      const right = asNumber(this.unary(), "multiply");
      const left = asNumber(value, "multiply");
      if (op === "/" && right === 0)
        throw new DemoTemplateError("ZeroDivisionError: division by zero");
      value = op === "*" ? left * right : left / right;
    }
    return value;
  }

  private unary(): Value {
    if (this.isNext("-")) {
      this.take();
      return -asNumber(this.unary(), "negate");
    }
    return this.filters();
  }

  private filters(): Value {
    let value = this.primary();
    while (this.isNext("|")) {
      this.take();
      const name = this.take().text;
      const args = this.isNext("(") ? this.args() : [];
      value = this.filter({ name, value, args });
    }
    return value;
  }

  private filter({ name, value, args }: { name: string; value: Value; args: Value[] }): Value {
    const hasDefault = args.length > 0;
    const orDefault = (read: () => number): number => {
      try {
        return read();
      } catch (error) {
        if (hasDefault && (name === "float" || name === "int")) return asNumber(args[0] ?? 0, name);
        throw error;
      }
    };
    switch (name) {
      case "float":
        return orDefault(() => asNumber(value, "float"));
      case "int":
        return orDefault(() => Math.trunc(asNumber(value, "int")));
      case "round": {
        const places = args.length > 0 ? asNumber(args[0] ?? 0, "round") : 0;
        const factor = 10 ** places;
        return Math.round(asNumber(value, "round") * factor) / factor;
      }
      case "abs":
        return Math.abs(asNumber(value, "abs"));
      case "default":
        return value === null || value === "" ? (args[0] ?? "") : value;
      default:
        throw new DemoTemplateError(`TemplateAssertionError: No filter named '${name}'.`);
    }
  }

  private args(): Value[] {
    this.take("(");
    const values: Value[] = [];
    while (!this.isNext(")")) {
      values.push(this.or());
      if (!this.isNext(")")) this.take(",");
    }
    this.take(")");
    return values;
  }

  private primary(): Value {
    const token = this.take();
    if (token.kind === "number") return Number(token.text);
    if (token.kind === "string") return token.text;
    if (token.text === "(") {
      this.depth += 1;
      if (this.depth > MAX_DEPTH) throw new DemoTemplateError(DEMO_TEMPLATE_LIMIT_ERROR);
      const value = this.or();
      this.take(")");
      this.depth -= 1;
      return value;
    }
    if (token.kind !== "name") throw new DemoTemplateError(DEMO_TEMPLATE_LIMIT_ERROR);
    if (token.text === "true" || token.text === "True") return true;
    if (token.text === "false" || token.text === "False") return false;
    if (token.text === "none" || token.text === "None") return null;
    if (!this.isNext("(")) {
      throw new DemoTemplateError(`UndefinedError: '${token.text}' is undefined`);
    }
    return this.call(token.text, this.args());
  }

  private stateOf(id: Value): HaState | undefined {
    const entityId = String(id).toLowerCase();
    this.entities.add(entityId);
    return this.states.get(entityId);
  }

  private call(name: string, args: Value[]): Value {
    switch (name) {
      case "states":
        return this.stateOf(args[0] ?? "")?.state ?? "unknown";
      case "is_state":
        return this.stateOf(args[0] ?? "")?.state === String(args[1] ?? "");
      case "has_value": {
        const state = this.stateOf(args[0] ?? "")?.state;
        return state !== undefined && state !== "unknown" && state !== "unavailable";
      }
      case "state_attr": {
        const attributes = (this.stateOf(args[0] ?? "")?.attributes ?? {}) as Record<
          string,
          unknown
        >;
        const value = Object.hasOwn(attributes, String(args[1]))
          ? attributes[String(args[1])]
          : null;
        return typeof value === "string" || typeof value === "number" || typeof value === "boolean"
          ? value
          : null;
      }
      case "float":
        return asNumber(args[0] ?? null, "float");
      case "int":
        return Math.trunc(asNumber(args[0] ?? null, "int"));
      default:
        throw new DemoTemplateError(`UndefinedError: '${name}' is undefined`);
    }
  }
}

const EXPRESSION = /\{\{([\s\S]*?)\}\}/g;

/** How HA writes a value into text: `True`, `21.5`, `None`. */
const asText = (value: Value): string => {
  if (value === true) return "True";
  if (value === false) return "False";
  if (value === null) return "None";
  return String(value);
};

const NUMBER_TEXT = /^-?\d+(?:\.\d+)?$/;

/** HA reads the rendered text back into a value: "22.5" is a number, "True" true (`parse_result`). */
function parsedLikeHa(text: string): Value {
  const trimmed = text.trim();
  if (NUMBER_TEXT.test(trimmed)) return Number(trimmed);
  if (trimmed === "True") return true;
  if (trimmed === "False") return false;
  if (trimmed === "None") return null;
  return text;
}

/** HA's first event of `render_template` for a demo state: `{ result, listeners }` or `{ error }`. */
export function renderDemoTemplate({
  template,
  states,
}: {
  template: string;
  states: ReadonlyMap<string, HaState>;
}): Record<string, unknown> {
  const entities = new Set<string>();
  try {
    if (template.length > MAX_DEMO_LENGTH || template.includes("{%") || template.includes("{#")) {
      throw new DemoTemplateError(DEMO_TEMPLATE_LIMIT_ERROR);
    }
    const parts = template.split(EXPRESSION);
    let text = "";
    parts.forEach((part, index) => {
      // split() with a group: even places are plain text, odd ones what stood inside {{ }}
      text += index % 2 === 0 ? part : asText(new Reader(tokenize(part), states, entities).read());
    });
    return {
      result: parsedLikeHa(text),
      listeners: { all: false, entities: [...entities].sort(), domains: [], time: false },
    };
  } catch (error) {
    const message = error instanceof DemoTemplateError ? error.message : DEMO_TEMPLATE_LIMIT_ERROR;
    return { error: message, level: "ERROR" };
  }
}
