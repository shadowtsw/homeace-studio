import type { Selector } from "@/core/blueprints/import/blueprintFormat";
import { isEmptyValue, valueAt, walk, type Raw } from "@/core/blueprints/import/tree";
import { plainCopy } from "@/utils/plainCopy";

/** The first value a key gets is the automation's own; a fixed value edited later is not. */
export function keepValue(values: Raw, key: string, value: unknown): void {
  if (!(key in values) && !isEmptyValue(value)) values[key] = plainCopy(value);
}

/**
 * "Welche Zutat?" → "Neue Zutat" on a thing that stayed fixed (counter-review G1): keeps the value
 * at `path` as the automation's own for switching over, when the automation has it somewhere. A
 * step added later, or a value changed in the draft, keeps nothing: switching over then asks for
 * it instead of taking a value the automation never had. A target ingredient takes the whole
 * target, as `useIngredientAt` puts it there.
 */
export function keepOwnValueAt(
  draft: { recipe: { flow: Raw }; originFlow: Raw; thingValues: Raw },
  { key, path, selector }: { key: string; path: string; selector: Selector },
): void {
  const parts = path.split(".");
  const isTarget = selector.kind === "target" && parts.at(-2) === "target";
  const value = valueAt(draft.recipe.flow, isTarget ? parts.slice(0, -1).join(".") : path);
  if (value === undefined) return;

  const wanted = JSON.stringify(value);
  let isOwn = false;
  walk(draft.originFlow, (item) => {
    if (!isOwn && typeof item === typeof value) isOwn = JSON.stringify(item) === wanted;
    return isOwn ? false : undefined;
  });
  if (isOwn) keepValue(draft.thingValues, key, value);
}
