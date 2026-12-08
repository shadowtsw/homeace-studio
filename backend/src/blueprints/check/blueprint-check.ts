import {
  GATE_PROBLEM,
  MAX_BLUEPRINT_BYTES,
  type GateProblem,
  type GateTexts,
} from "../../core/blueprints/blueprintFormat";
import { flowActions, type FlowActions } from "../../core/blueprints/flowActions";
import { checkBlueprint } from "../../core/blueprints/gate";
import { haveALook, type Look } from "../../core/blueprints/haveALook";
import { blueprintTree, recipeFromBlueprint, type Recipe } from "../../core/blueprints/recipe";
import { hasOwn, isRecord } from "../../core/blueprints/tree";
import { writeYaml } from "../../core/blueprints/yamlWriter";
import { readHaYaml } from "./ha-yaml";

/**
 * What the check of a blueprint from outside found: the recipe and the YAML HomeAce writes for HA,
 * or why it is refused. `yaml` is the only text HA ever gets; the original is never passed on.
 * `actions` lists what the flow calls, the powerful ones marked (core `flowActions`); `looks` are
 * the lines of "Schau drauf" (core `haveALook`).
 */
export type BlueprintCheck =
  | {
      isOk: true;
      recipe: Recipe;
      text: GateTexts;
      actions: FlowActions;
      looks: Look[];
      yaml: string;
    }
  | { isOk: false; problems: GateProblem[] };

/**
 * What the worker is asked to check: a text (file, link, pasted), a recipe (own blueprint) or a tree
 * (an installed blueprint read through HA).
 */
export type BlueprintCheckRequest = { text: string } | { recipe: unknown } | { tree: unknown };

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

  return checkTree(read.tree, bytes);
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

export function runCheck(request: BlueprintCheckRequest): BlueprintCheck {
  if ("text" in request) return checkBlueprintText(request.text);
  if ("recipe" in request) return checkRecipe(request.recipe);
  return checkTree(request.tree, 0);
}

function checkTree(tree: unknown, bytes: number): BlueprintCheck {
  const gate = checkBlueprint({ tree, byteLength: bytes });
  if (!gate.isOk) return gate;

  const recipe = recipeFromBlueprint(gate.blueprint);
  const written = blueprintTree(recipe);
  const yaml = writeYaml(written);
  // Before reading it back: a written text too large for HomeAce is refused without the slow read
  if (Buffer.byteLength(yaml, "utf8") > MAX_BLUEPRINT_BYTES) {
    return refuse({ code: GATE_PROBLEM.tooLarge, path: "", params: { max: MAX_BLUEPRINT_BYTES } });
  }

  // What HA reads from the written text must be what was checked, nothing more. The reader refuses
  // every character PyYAML reads otherwise (NEL, LS, PS, C1, a lone CR), so a writer that let one
  // through raw would be refused here instead of handing HA another tree
  const again = readHaYaml(yaml);
  if (!again.isOk || !isSameTree(again.tree, written)) {
    return refuse({ code: GATE_PROBLEM.unreadable, path: "" });
  }

  const actions = flowActions(recipe);
  return { isOk: true, recipe, text: gate.text, actions, looks: haveALook(recipe, actions), yaml };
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

function refuse(problem: GateProblem): BlueprintCheck {
  return { isOk: false, problems: [problem] };
}
