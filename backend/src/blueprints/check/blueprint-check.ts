import {
  GATE_PROBLEM,
  INPUT_TAG,
  MAX_BLUEPRINT_BYTES,
  type GateProblem,
  type GateTexts,
} from "../../core/blueprints/import/blueprintFormat";
import { flowActions, type FlowActions } from "../../core/blueprints/import/flowActions";
import { checkBlueprint } from "../../core/blueprints/import/gate";
import { haveALook, type Look } from "../../core/blueprints/import/haveALook";
import {
  blueprintTree,
  recipeFromBlueprint,
  type Recipe,
} from "../../core/blueprints/recipe/recipe";
import { hasOwn, isRecord, type Raw } from "../../core/blueprints/import/tree";
import { writeYaml } from "../../core/blueprints/recipe/yamlWriter";
import { cleanValues, MAX_YAML_VALUE_BYTES, VALUES_PROBLEM } from "../blueprint-values";
import { exactKeyText, type ExactTree } from "./exact-keys";
import { readHaYaml } from "./ha-yaml";

/**
 * What the check of a blueprint from outside found: the recipe and the YAML HomeAce writes for HA,
 * or why it is refused. `yaml` is the only text HA ever gets; the original is never passed on.
 * `actions` lists what the flow calls, the powerful ones marked (core `flowActions`); `looks` are
 * the lines of "Schau drauf" (core `haveALook`).
 */
export type BlueprintCheck = AcceptedCheck | RefusedCheck;
type AcceptedCheck = {
  isOk: true;
  recipe: Recipe;
  text: GateTexts;
  actions: FlowActions;
  looks: Look[];
  yaml: string;
};
type RefusedCheck = { isOk: false; problems: GateProblem[] };

/**
 * What the worker is asked to check: a text (file, link, pasted), a recipe (own blueprint) or a tree
 * (an installed blueprint read through HA).
 */
export type BlueprintCheckRequest = { text: string } | { recipe: unknown } | { tree: unknown };

/**
 * A value typed as YAML for an input without a field of its own (selector `object`, 0.17 point 6):
 * the plain JSON HA would read from it, or why not (line and column, never the text).
 */
export type YamlValueCheck =
  { isOk: true; value: unknown } | { isOk: false; problems: GateProblem[] };

/** What the worker is asked to read: one YAML value. */
export type YamlValueRequest = { yamlValue: string };

/** Everything the worker answers. */
export type WorkerRequest = BlueprintCheckRequest | YamlValueRequest;
export type WorkerAnswer = BlueprintCheck | YamlValueCheck;

/**
 * The whole check of a blueprint text: size, YAML read like HA, gate, recipe, written again, and the
 * written YAML read back must be the same tree. Pure and synchronous; the caller runs it in the
 * worker with time and memory limits (`BlueprintCheckerService`).
 */
export function checkBlueprintText(text: string): BlueprintCheck {
  const bytes = Buffer.byteLength(text, "utf8");
  if (bytes > MAX_BLUEPRINT_BYTES) {
    return refuse({
      code: GATE_PROBLEM.tooLarge,
      path: "",
      params: { bytes, max: MAX_BLUEPRINT_BYTES },
    });
  }

  const read = readHaYaml(text);
  if (!read.isOk) return refuse(read.problem);

  const check = checkTree(read.tree, bytes);
  return check.isOk && read.exact ? withExactKeys({ check, exact: read.exact, bytes }) : check;
}

/**
 * The check of a text with keys that are no text for HA (`0: 5`): what HomeAce shows stays, what HA
 * gets is written from the tree with the keys as they stand in the file.
 */
function withExactKeys({
  check,
  exact,
  bytes,
}: {
  check: AcceptedCheck;
  exact: ExactTree;
  bytes: number;
}): BlueprintCheck {
  if (!exact.isOk) return refuse(exact.problem);
  const gate = checkBlueprint({ tree: exact.tree, byteLength: bytes });
  if (!gate.isOk) return refuse({ code: GATE_PROBLEM.keyNotText, path: "" });

  const written = writeChecked({
    tree: blueprintTree(recipeFromBlueprint(gate.blueprint)),
    hasExactKeys: true,
  });
  return written.isOk ? { ...check, yaml: written.yaml } : written;
}

/**
 * The check of a recipe the frontend sends (an own blueprint, scene B): its blueprint tree goes
 * through the same gate as a file from outside, so a recipe cannot hold more than a file could.
 */
export function checkRecipe(recipe: unknown): BlueprintCheck {
  let tree: unknown;
  try {
    tree = blueprintTree(recipe as Recipe);
  } catch {
    return refuse({ code: GATE_PROBLEM.notBlueprint, path: "" });
  }
  return checkTree(tree, 0);
}

/**
 * A YAML value read like HA reads it, within the limits of values from the browser: small, no tag
 * at all (also no `!input`), plain JSON (a date is refused), at most `MAX_VALUE_DEPTH` deep and
 * `MAX_VALUE_NODES` parts. Pure and synchronous; runs in the worker like a blueprint text. An empty
 * text is no value (`null`): HA takes the default then.
 */
export function checkYamlValue(text: string): YamlValueCheck {
  const bytes = Buffer.byteLength(text, "utf8");
  if (bytes > MAX_YAML_VALUE_BYTES) {
    return refuse({
      code: GATE_PROBLEM.tooLarge,
      path: "",
      params: { bytes, max: MAX_YAML_VALUE_BYTES },
    });
  }
  if (text.trim() === "") return { isOk: true, value: null };

  const read = readHaYaml(text);
  if (!read.isOk) return refuse(read.problem);

  // `!input` belongs to a blueprint's own text, never to a value (cleanValues refuses its key)
  const clean = cleanValues({ values: { value: read.tree }, keys: ["value"] });
  if (!clean.isOk) {
    if (clean.problem === VALUES_PROBLEM.limit)
      return refuse({ code: GATE_PROBLEM.limit, path: "" });
    const code = hasInputTag(read.tree) ? GATE_PROBLEM.forbiddenTag : GATE_PROBLEM.wrongType;
    return refuse({ code, path: "" });
  }
  return { isOk: true, value: clean.values.value ?? null };
}

/** Somewhere in the tree an `!input` as the reader resolves it. */
function hasInputTag(tree: unknown): boolean {
  const stack: unknown[] = [tree];
  let seen = 0;
  while (stack.length > 0 && seen < MAX_TAG_SCAN) {
    const item = stack.pop();
    seen += 1;
    if (Array.isArray(item)) stack.push(...(item as unknown[]));
    else if (isRecord(item)) {
      if (hasOwn(item, INPUT_TAG)) return true;
      stack.push(...Object.values(item));
    }
  }
  return false;
}

/** Parts looked at for an `!input` before the answer is only "wrong type"; the limit came first. */
const MAX_TAG_SCAN = 10_000;

export function runCheck(request: WorkerRequest): WorkerAnswer {
  if ("yamlValue" in request) return checkYamlValue(request.yamlValue);
  if ("text" in request) return checkBlueprintText(request.text);
  if ("recipe" in request) return checkRecipe(request.recipe);
  return checkTree(request.tree, 0);
}

function checkTree(tree: unknown, bytes: number): BlueprintCheck {
  const gate = checkBlueprint({ tree, byteLength: bytes });
  if (!gate.isOk) return gate;

  const recipe = recipeFromBlueprint(gate.blueprint);
  const written = writeChecked({ tree: blueprintTree(recipe) });
  if (!written.isOk) return written;

  const actions = flowActions(recipe);
  const looks = haveALook(recipe, actions);
  return { isOk: true, recipe, text: gate.text, actions, looks, yaml: written.yaml };
}

/** The YAML of a blueprint, once it is sure that HA reads exactly this tree from it. */
function writeChecked({
  tree,
  hasExactKeys = false,
}: {
  tree: Raw;
  hasExactKeys?: boolean;
}): { isOk: true; yaml: string } | RefusedCheck {
  const yaml = writeYaml(tree, hasExactKeys ? { plainKeyOf: exactKeyText } : {});
  // Before reading it back: a written text too large for HomeAce is refused without the slow read
  if (Buffer.byteLength(yaml, "utf8") > MAX_BLUEPRINT_BYTES) {
    return refuse({ code: GATE_PROBLEM.tooLarge, path: "", params: { max: MAX_BLUEPRINT_BYTES } });
  }

  // What HA reads from the written text must be what was checked, nothing more. The reader refuses
  // every character PyYAML reads otherwise (NEL, LS, PS, C1, a lone CR), so a writer that let one
  // through raw would be refused here instead of handing HA another tree
  const again = readHaYaml(yaml);
  if (!again.isOk || !isSameTree(hasExactKeys ? exactOf(again) : again.tree, tree)) {
    return refuse({ code: GATE_PROBLEM.unreadable, path: "" });
  }
  return { isOk: true, yaml };
}

function exactOf({ exact }: { exact?: ExactTree }): unknown {
  return exact?.isOk ? exact.tree : undefined;
}

/** The same plain JSON tree (no prototypes compared: tests run in another realm). */
export function isSameTree(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((item, index) => isSameTree(item, b[index]));
  }
  if (!isRecord(a) || !isRecord(b)) return false;
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  return keys.every((key) => hasOwn(b, key) && isSameTree(a[key], b[key]));
}

function refuse(problem: GateProblem): RefusedCheck {
  return { isOk: false, problems: [problem] };
}
