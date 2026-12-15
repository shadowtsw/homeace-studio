// Copied from core/blueprints/recipe/adopt.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { useVariableForEntity } from "../import/formulas";
import { fillRecipe, type Recipe } from "./recipe";
import { isRecord, own, type Raw } from "../import/tree";

/**
 * "Automation auf die Blueprint umstellen" (0.17, owner 08.12.): an automation runs from its own
 * blueprint with its values afterwards. Before that, the app and the backend compare what the
 * blueprint makes with these values against the automation as it is: the same means it runs exactly
 * as before; otherwise the owner confirms on purpose.
 */

/** Keys of the automation that are not its flow; they stay with it when it switches. */
const OWN_KEYS = new Set(["id", "alias", "description", "use_blueprint"]);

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
      const key = bridge.isTriggerVariable ? "trigger_variables" : "variables";
      const madeVariables = own(made, key);
      const entityId = isRecord(madeVariables) ? own(madeVariables, bridge.variable) : undefined;
      if (typeof entityId !== "string" || entityId === "") continue;
      const variables = isRecord(own(result, key)) ? (own(result, key) as Raw) : {};
      if (Object.hasOwn(variables, bridge.variable)) continue;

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
      result = { ...replaced, [key]: { [bridge.variable]: entityId, ...variables } };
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

/** JSON with keys sorted at every level, so the order of keys does not count. */
function canonical(value: unknown): string {
  const sort = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(sort);
    if (isRecord(node)) {
      return Object.fromEntries(
        Object.keys(node)
          .sort()
          .map((key) => [key, sort(node[key])]),
      );
    }
    return node;
  };
  return JSON.stringify(sort(value));
}
