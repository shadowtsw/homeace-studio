// Copied from core/blueprints/adopt.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { fillRecipe, type Recipe } from "./recipe";
import { isRecord, type Raw } from "./tree";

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
  return { isSame: canonical(flowOf(filled.config)) === canonical(flowOf(config)), missing: [] };
}

function flowOf(config: Raw): Raw {
  return Object.fromEntries(Object.entries(config).filter(([key]) => !OWN_KEYS.has(key)));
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
