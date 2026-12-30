// Copied from core/blueprints/recipe/adopt.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { useVariableForEntity } from "../import/formulas";
import { listOf } from "../import/formulas";
import { isRecord, own, type Raw } from "../import/tree";
import { insertVariables, VARIABLE_LISTS, variablesOf } from "../import/variableOrder";
import { fillRecipe, type Recipe } from "./recipe";

/**
 * "Automation auf die Blueprint umstellen" (0.17, owner 08.12.): an automation runs from its own
 * blueprint with its values afterwards. Before that, the app and the backend compare what the
 * blueprint makes with these values against the automation as it is: the same means it runs exactly
 * as before; otherwise the owner confirms on purpose.
 */

/** Keys of the automation that are not its flow; they stay with it when it switches. */
const OWN_KEYS = new Set(["id", "alias", "description", "use_blueprint"]);

/** Mappings whose order counts, at the top and in a step. */
const ORDERED_LISTS = new Set<string>(VARIABLE_LISTS);

export type AdoptCheck = {
  /** The blueprint with these values makes the same flow as the automation has now. */
  isSame: boolean;
  /** Required ingredients without a value: it would stand still. */
  missing: string[];
};

/**
 * Whether the blueprint with these values makes the same flow as the automation has now. A required
 * value without a value is named instead and nothing is compared.
 *
 * @param options.recipe - The own blueprint the automation would switch onto.
 * @param options.values - The values for its ingredients.
 * @param options.config - The automation as it is stored (its own keys are left out of the comparison).
 */

export function checkAdopt({
  recipe,
  values,
  config,
}: {
  recipe: Recipe;
  values: Raw;
  config: Raw;
}): AdoptCheck {
  const filled = fillRecipe({ recipe, values });
  if (!filled.config) return { isSame: false, missing: filled.missing };
  const made = flowOf(filled.config);
  const now = withBridges({ flow: flowOf(config), made, recipe });
  return { isSame: canonical(unpacked(made)) === canonical(unpacked(now)), missing: [] };
}

function flowOf(config: Raw): Raw {
  return Object.fromEntries(Object.entries(config).filter(([key]) => !OWN_KEYS.has(key)));
}

/**
 * The automation in the form the blueprint gives it (Session 36, R36-3): where the blueprint reads
 * an entity of a formula through a bridge (`variables: { lux: sensor.lux }`, `states(lux)`), the
 * automation names it in quotes (`states('sensor.lux')`). Both run the same, so the automation gets
 * the same bridge, made the way "Blueprint daraus machen" made it (`useVariableForEntity`), before
 * the two are compared. Only a bridge whose value is that entity and that the formulas really read;
 * any other difference stays one.
 */
function withBridges({ flow, made, recipe }: { flow: Raw; made: Raw; recipe: Recipe }): Raw {
  let result = flow;
  for (const ingredient of recipe.ingredients) {
    for (const bridge of ingredient.bridges ?? []) {
      const list = listOf(bridge);
      const madeVariables = variablesOf(made, list);
      const entityId = own(madeVariables, bridge.variable);
      if (typeof entityId !== "string" || entityId === "") continue;
      if (Object.hasOwn(variablesOf(result, list), bridge.variable)) continue;

      let count = 0;
      const replace = (node: unknown): unknown => {
        if (typeof node === "string") {
          const next = useVariableForEntity({
            template: node,
            entityId,
            variable: bridge.variable,
          });
          count += next.count;
          return next.template;
        }
        if (Array.isArray(node)) return node.map(replace);
        if (isRecord(node))
          return Object.fromEntries(
            Object.entries(node).map(([name, inner]) => [name, replace(inner)]),
          );
        return node;
      };
      const replaced = replace(result) as Raw;
      if (count === 0) continue;
      // Where the blueprint has it, so only the order of the automation's own variables counts
      const variables = insertVariables({
        existing: variablesOf(replaced, list),
        added: { [bridge.variable]: entityId },
        names: Object.keys(madeVariables),
      });
      result = { ...replaced, [list]: variables };
    }
  }
  return result;
}

/**
 * A step that only runs a list of steps (`- sequence: [...]`, the way HomeAce writes a place for own
 * steps, 0.17-Fund 15) runs like those steps standing in its place, so it is unpacked before the
 * two are compared. Not inside `parallel` (there it keeps its steps together in one branch), and
 * not when a step inside keeps variables (`variables`, `response_variable`): HA keeps those
 * inside the sequence.
 */
function unpacked(value: unknown, parentKey = ""): unknown {
  if (Array.isArray(value)) {
    return value.flatMap((item) =>
      parentKey !== "parallel" && isPlainSequence(item)
        ? (unpacked(item.sequence, "sequence") as unknown[])
        : [unpacked(item)],
    );
  }
  if (isRecord(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, inner]) => [key, unpacked(inner, key)]),
    );
  }
  return value;
}

function isPlainSequence(item: unknown): item is { sequence: unknown[] } {
  if (!isRecord(item) || Object.keys(item).length !== 1 || !Array.isArray(item.sequence)) {
    return false;
  }
  return item.sequence.every(
    (step) => isRecord(step) && !("variables" in step) && !("response_variable" in step),
  );
}

/**
 * JSON with keys sorted at every level, so the order of keys does not count. Only variables keep
 * theirs: HA works them out from top to bottom, one below another can read it (0.18, Fund 177).
 */
function canonical(value: unknown): string {
  const sort = (node: unknown, parentKey = ""): unknown => {
    if (Array.isArray(node)) return node.map((item) => sort(item));
    if (!isRecord(node)) return node;
    const entries = Object.entries(node).map(([key, inner]) => [key, sort(inner, key)] as const);
    if (ORDERED_LISTS.has(parentKey)) return entries;
    return Object.fromEntries(entries.sort(([a], [b]) => (a < b ? -1 : 1)));
  };
  return JSON.stringify(sort(value));
}
