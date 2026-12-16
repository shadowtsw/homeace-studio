// Copied from core/blueprints/import/gate.ts by scripts/sync-core.mjs. Edit it there and run the script.
import {
  BLUEPRINT_DOMAIN,
  BODY_KEYS,
  GATE_PROBLEM,
  HEADER_KEYS,
  HOMEASSISTANT_KEYS,
  INPUT_KEYS,
  INPUT_TAG,
  MAX_BLUEPRINT_BYTES,
  MAX_INPUTS,
  MAX_TEXT_LENGTH,
  MAX_TREE_DEPTH,
  MAX_TREE_NODES,
  SECTION_KEYS,
  type GateProblem,
  type GateProblemCode,
  type GateResult,
} from "./blueprintFormat";
import { cutTextsOf } from "./cutTexts";
import { readBlueprint } from "./readBlueprint";
import { readSelector } from "./selectors";
import {
  FORBIDDEN_KEYS,
  hasOwn,
  inputRef,
  isRecord,
  isWellFormedText,
  join,
  own,
  type Raw,
} from "./tree";
import { readVisible } from "./visibility";

/**
 * The gate ("Türsteher") for a blueprint from outside: a link, a file, pasted text. Whoever parses
 * the YAML hands the tree in, with every `!input name` as `{ "!input": "name" }` and nothing else
 * from YAML's tags (see docs/features/blueprints.md). The gate checks the size first, then a strict
 * schema with allow-lists, and builds a fresh tree from what it allows: the input itself is never
 * passed on, never merged and never changed. The backend runs the same gate again before it saves.
 *
 * @param tree - The parsed YAML.
 * @param byteLength - Size of the text in bytes, when the caller has it.
 */
export function checkBlueprint({
  tree,
  byteLength = 0,
}: {
  tree: unknown;
  byteLength?: number;
}): GateResult {
  if (byteLength > MAX_BLUEPRINT_BYTES) {
    return refuse(GATE_PROBLEM.tooLarge, "", { bytes: byteLength, max: MAX_BLUEPRINT_BYTES });
  }

  const gate = createGate();
  const clean = gate.copyValue(tree, "", 0);
  if (gate.problems.length > 0) return { isOk: false, problems: gate.problems };
  if (!isRecord(clean) || !isRecord(own(clean, "blueprint"))) {
    return refuse(GATE_PROBLEM.notBlueprint, "");
  }

  const fresh = gate.checkSchema(clean);
  if (gate.problems.length > 0 || !fresh) return { isOk: false, problems: gate.problems };

  const blueprint = readBlueprint(fresh);
  if (blueprint.undefinedInputs.length > 0) {
    const problems = blueprint.undefinedInputs.map((input): GateProblem => ({
      code: GATE_PROBLEM.undefinedInput,
      path: "",
      params: { input },
    }));
    return { isOk: false, problems };
  }

  const cut = cutTextsOf(own(fresh, "blueprint"));
  const text = {
    name: blueprint.name,
    description: blueprint.description,
    author: blueprint.author,
    ...(cut ? { cut } : {}),
  };
  return { isOk: true, blueprint, text };
}

function refuse(
  code: GateProblemCode,
  path: string,
  params?: Record<string, string | number>,
): GateResult {
  return { isOk: false, problems: [{ code, path, ...(params ? { params } : {}) }] };
}

/** An input name HA can resolve and HomeAce can use in paths: no dots, no spaces, no quotes. */
const INPUT_NAME = /^[A-Za-z0-9_][A-Za-z0-9_-]{0,99}$/;
/** Stop collecting after so many problems; one is enough to refuse. */
const MAX_PROBLEMS = 50;

function createGate() {
  const problems: GateProblem[] = [];
  let nodes = 0;

  function report(code: GateProblemCode, path: string, params?: Record<string, string | number>) {
    if (problems.length < MAX_PROBLEMS)
      problems.push({ code, path, ...(params ? { params } : {}) });
  }

  /** A fresh copy of plain JSON with `InputRef`s; anything else is reported and left out. */
  function copyValue(value: unknown, path: string, depth: number): unknown {
    nodes += 1;
    if (nodes > MAX_TREE_NODES) {
      if (nodes === MAX_TREE_NODES + 1) report(GATE_PROBLEM.limit, path, { max: MAX_TREE_NODES });
      return null;
    }
    if (depth > MAX_TREE_DEPTH) {
      report(GATE_PROBLEM.limit, path, { maxDepth: MAX_TREE_DEPTH });
      return null;
    }
    if (typeof value === "string") {
      if (value.length > MAX_TEXT_LENGTH)
        report(GATE_PROBLEM.limit, path, { maxText: MAX_TEXT_LENGTH });
      else if (!isWellFormedText(value)) report(GATE_PROBLEM.unreadable, path);
      return value;
    }
    if (typeof value === "number") {
      if (!Number.isFinite(value)) report(GATE_PROBLEM.wrongType, path);
      return value;
    }
    if (typeof value === "boolean" || value === null) return value;
    if (Array.isArray(value))
      return value.map((item, index) => copyValue(item, join(path, index), depth + 1));
    if (isPlainObject(value)) return copyObject(value, path, depth);

    report(GATE_PROBLEM.wrongType, path, { type: typeof value });
    return null;
  }

  function copyObject(value: Raw, path: string, depth: number): unknown {
    if (hasOwn(value, INPUT_TAG)) {
      const name = value[INPUT_TAG];
      const isExact = Object.keys(value).length === 1 && typeof name === "string";
      if (!isExact) {
        report(GATE_PROBLEM.badInputTag, path);
        return null;
      }
      if (!INPUT_NAME.test(name))
        report(GATE_PROBLEM.badInputName, path, { input: name.slice(0, 100) });
      return inputRef(name);
    }

    const copy: Raw = {};
    for (const key of Object.keys(value)) {
      if (FORBIDDEN_KEYS.has(key)) {
        report(GATE_PROBLEM.forbiddenKey, path, { key });
        continue;
      }
      if (key.length > MAX_TEXT_LENGTH) {
        report(GATE_PROBLEM.limit, path, { maxText: MAX_TEXT_LENGTH });
        continue;
      }
      // Reported at the mapping: the key itself is no text to show
      if (!isWellFormedText(key)) {
        report(GATE_PROBLEM.unreadable, path);
        continue;
      }
      copy[key] = copyValue(value[key], join(path, key), depth + 1);
    }
    return copy;
  }

  /** The fresh tree with only the keys the schema allows; null when the frame is wrong. */
  function checkSchema(tree: Raw): Raw | null {
    const header = own(tree, "blueprint") as Raw;
    onlyKeys(header, HEADER_KEYS, "blueprint");

    const domain = own(header, "domain");
    if (domain !== BLUEPRINT_DOMAIN.automation && domain !== BLUEPRINT_DOMAIN.script) {
      report(GATE_PROBLEM.unsupportedDomain, "blueprint.domain", {
        domain: typeof domain === "string" ? domain.slice(0, 40) : typeof domain,
      });
      return null;
    }
    for (const key of ["name", "description", "author", "source_url"]) {
      const text = own(header, key);
      if (text !== undefined && typeof text !== "string")
        report(GATE_PROBLEM.wrongType, `blueprint.${key}`);
    }
    // HA needs a name; a name of the wrong type is reported above
    if (own(header, "name") === undefined) report(GATE_PROBLEM.wrongType, "blueprint.name");

    const homeassistant = own(header, "homeassistant");
    if (homeassistant !== undefined) {
      if (!isRecord(homeassistant)) report(GATE_PROBLEM.wrongType, "blueprint.homeassistant");
      else onlyKeys(homeassistant, HOMEASSISTANT_KEYS, "blueprint.homeassistant");
    }

    checkInputs(own(header, "input"));
    onlyKeys(tree, ["blueprint", ...BODY_KEYS[domain]], "");
    return tree;
  }

  function checkInputs(inputs: unknown): void {
    if (inputs === undefined || inputs === null) return;
    if (!isRecord(inputs)) {
      report(GATE_PROBLEM.wrongType, "blueprint.input");
      return;
    }

    const seen = new Set<string>();
    for (const [key, definition] of Object.entries(inputs)) {
      const path = `blueprint.input.${key}`;
      const isSection = isRecord(definition) && hasOwn(definition, "input");
      if (!isSection) {
        checkInput(key, definition, path, seen);
        continue;
      }
      onlyKeys(definition, SECTION_KEYS, path);
      checkVisible(definition, path);
      const inner = own(definition, "input");
      if (!isRecord(inner)) {
        report(GATE_PROBLEM.wrongType, `${path}.input`);
        continue;
      }
      for (const [innerKey, innerDefinition] of Object.entries(inner)) {
        checkInput(innerKey, innerDefinition, `${path}.input.${innerKey}`, seen);
      }
    }
    if (seen.size > MAX_INPUTS)
      report(GATE_PROBLEM.limit, "blueprint.input", { maxInputs: MAX_INPUTS });
  }

  function checkInput(key: string, definition: unknown, path: string, seen: Set<string>): void {
    if (!INPUT_NAME.test(key))
      report(GATE_PROBLEM.badInputName, path, { input: key.slice(0, 100) });
    if (seen.has(key)) report(GATE_PROBLEM.duplicateInput, path, { input: key });
    seen.add(key);

    // HA allows an input with nothing at all (`motion:` with no value)
    if (definition === null) return;
    if (!isRecord(definition)) {
      report(GATE_PROBLEM.wrongType, path);
      return;
    }
    onlyKeys(definition, INPUT_KEYS, path);
    checkVisible(definition, path);
    for (const textKey of ["name", "description"]) {
      const text = own(definition, textKey);
      if (text !== undefined && text !== null && typeof text !== "string") {
        report(GATE_PROBLEM.wrongType, `${path}.${textKey}`);
      }
    }
    if (readSelector(own(definition, "selector")) === null)
      report(GATE_PROBLEM.badSelector, `${path}.selector`);
  }

  /** `visible` of an input or a section strictly by HA's schema (`visibility.ts`). */
  function checkVisible(definition: Raw, path: string): void {
    if (!hasOwn(definition, "visible")) return;
    const { problems: found } = readVisible(own(definition, "visible"), `${path}.visible`);
    for (const problem of found)
      report(GATE_PROBLEM.badVisible, problem.path, { reason: problem.reason });
  }

  function onlyKeys(raw: Raw, allowed: readonly string[], path: string): void {
    for (const key of Object.keys(raw)) {
      if (!allowed.includes(key))
        report(GATE_PROBLEM.unknownKey, join(path, key), { key: key.slice(0, 100) });
    }
  }

  return { problems, copyValue, checkSchema };
}

/** Only objects made by a parser or `{}`; class instances (Date, Map, …) are refused. */
function isPlainObject(value: unknown): value is Raw {
  if (!isRecord(value)) return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}
