import type { Selector } from "@/core/blueprints/import/blueprintFormat";
import { checkAdopt, type AdoptCheck } from "@/core/blueprints/recipe/adopt";
import type { Recipe } from "@/core/blueprints/recipe/recipe";
import { withoutEmptyValues } from "@/core/blueprints/import/selectors";
import {
  isEmptyValue,
  isInputRef,
  isRecord,
  isTemplate,
  join,
  valueAt,
  walk,
  type Raw,
} from "@/core/blueprints/import/tree";
import { canCarryMark, isInDefault } from "@/utils/blueprints/followMarks";
import { renamedIn, type TriggerIdRename } from "@/utils/flow/triggerIdRename";
import { plainCopy } from "@/utils/plainCopy";

/**
 * "Automation auf die Blueprint umstellen" right after "Blueprint daraus machen" (counter-review
 * G14): every ingredient gets the value the automation has at that very place of its own flow,
 * whatever page B did to the fixed value there before; a value typed on page B is the blueprint's
 * own. `origins` (path → path in `originFlow`) starts with every value at its own place and follows
 * the steps (`followPlaces`). Values never move inside a step, so where a step stood in the
 * automation follows from any of its values that still carries a place. A copied step stands where
 * its original stood (owner 17.12.). A step added on page B stood nowhere: its ingredients get no
 * value of the automation, switching over names them as missing (review 16.12., finding 1).
 */

/** What switching over reads of the draft of a new blueprint (`FreshDraft`). */
export type OwnSource = {
  recipe: { flow: Raw; ingredients: { key: string; selector: Selector }[] };
  originFlow: Raw;
  origins?: Record<string, string>;
  thingValues: Raw;
  /** Ingredients made fixed again, by key: their places now. */
  was?: Record<string, { paths: readonly string[] }>;
  /** Trigger IDs renamed on page B: the automation's own steps still ask for the old ones. */
  idRenames?: TriggerIdRename[];
};

/** Every value of a new draft's flow that can follow its step, at its own place. */
export function originsOf(flow: Raw): Record<string, string> {
  const origins: Record<string, string> = {};
  walk(flow, (value, path) => {
    if (canCarryMark(path.split(".").at(-1) ?? "", value)) origins[path] = path;
  });
  return origins;
}

/**
 * The deepest step around a path (a mapping in a list: a trigger, a condition, an action, a step
 * of a branch), or "" for the flow itself.
 */
function stepOf(flow: Raw, path: string): string {
  const parts = path.split(".");
  for (let end = parts.length; end > 0; end -= 1) {
    if (!/^\d+$/.test(parts[end - 1] ?? "")) continue;
    const list = valueAt(flow, parts.slice(0, end - 1).join("."));
    const item = valueAt(flow, parts.slice(0, end).join("."));
    if (Array.isArray(list) && isRecord(item) && !isInputRef(item)) {
      return parts.slice(0, end).join(".");
    }
  }
  return "";
}

/**
 * Where the places of the draft stood in the automation: path → path in `originFlow`, or null
 * for a place in a step of page B (or one whose values disagree, which no change makes). The flow
 * itself never moves.
 */
export function ownPathsOf(
  draft: Pick<OwnSource, "recipe" | "origins">,
): (path: string) => string | null {
  const flow = draft.recipe.flow;
  const stepWas = new Map<string, string | null>();
  for (const [path, origin] of Object.entries(draft.origins ?? {})) {
    if (isInDefault(path) || valueAt(flow, path) === undefined) continue;
    const step = stepOf(flow, path);
    if (step === "") continue;
    const inner = path.slice(step.length + 1);
    const was = origin.endsWith(`.${inner}`) ? origin.slice(0, -inner.length - 1) : null;
    const known = stepWas.get(step);
    stepWas.set(step, known === undefined || known === was ? was : null);
  }
  return (path) => {
    const step = stepOf(flow, path);
    if (step === "") return path;
    const was = stepWas.get(step);
    if (was === undefined || was === null) return null;
    return path === step ? was : `${was}${path.slice(step.length)}`;
  };
}

/**
 * A value set on page B, perhaps in a new form (`{days: 1}` → `{hours: 24, …}`), keeps the place
 * of its step in the automation (G14 review, H1): a step holds its place only by its plain values,
 * so each plain value under `path` in the new `flow` takes the place `path` had. Called before the
 * draft takes the new flow.
 */
export function keepPlaceOnSet(
  draft: OwnSource,
  { path, flow }: { path: string; flow: Raw },
): void {
  const origins = draft.origins;
  const place = origins ? ownPathsOf(draft)(path) : null;
  if (!origins || place === null) return;
  // Places of values the set took away are passed over (`ownPathsOf` reads only values still there)
  walk(
    valueAt(flow, path),
    (value, at) => {
      if (canCarryMark(at.split(".").at(-1) ?? "", value))
        origins[at] = place + at.slice(path.length);
    },
    path,
  );
}

/**
 * A fixed value becomes the ingredient `key` ("Optional", "Pflicht"): switching over gives it the
 * automation's value at its places, also an empty one. A field page B added to a step of the
 * automation (`not_to` for `to`, "für 5 Minuten"): page B's value as it is now, and switching says
 * it runs differently (G14 review, H2 and H5, owner 17.12.). Under `earlier`, the key its places had
 * before they were fixed, the value it had stays when neither applies (a step that lost its place).
 * A step of page B: no value, never one left from an ingredient that had the key before.
 */
export function keepOwnValue(
  draft: OwnSource,
  { key, paths, earlier }: { key: string; paths: readonly string[]; earlier?: string },
): void {
  const ownPath = ownPathsOf(draft);
  const places = paths.map((path) => ({ path, origin: ownPath(path) }));
  for (const { origin } of places) {
    const value = origin === null ? undefined : valueAt(draft.originFlow, origin);
    if (value === undefined) continue;
    draft.thingValues[key] = plainCopy(value);
    return;
  }
  const added = places.find(
    ({ path, origin }) => origin !== null && !isEmptyValue(valueAt(draft.recipe.flow, path)),
  );
  if (added) draft.thingValues[key] = plainCopy(valueAt(draft.recipe.flow, added.path));
  else if (key !== earlier) delete draft.thingValues[key];
}

/**
 * "Welche Zutat?" → "Neue Zutat" on a thing that stayed fixed (counter-review G1): as
 * `keepOwnValue`; a target ingredient takes the whole target, as `useIngredientAt` puts it there.
 */
export function keepOwnThing(
  draft: OwnSource,
  { key, path, selector }: { key: string; path: string; selector: Selector },
): void {
  const parts = path.split(".");
  const isTarget = selector.kind === "target" && parts.at(-2) === "target";
  keepOwnValue(draft, { key, paths: [isTarget ? parts.slice(0, -1).join(".") : path] });
}

/**
 * The values for switching over, by key (never by path, review 16.12., finding 1): only for
 * ingredients the recipe still has (the backend refuses a value for an unknown one), and no empty
 * one: the backend counts an empty value as none (`checkValues`), so the check here does too.
 */
export function adoptValuesOf(draft: OwnSource): Raw {
  const inputs = draft.recipe.ingredients;
  const given = withoutEmptyValues({ values: plainCopy(draft.thingValues), inputs });
  return Object.fromEntries(
    inputs.flatMap(({ key }) => (Object.hasOwn(given, key) ? [[key, given[key]]] : [])),
  );
}

/**
 * Before switching: does the automation run exactly as before, and is nothing missing? `isEmpty`:
 * every required value that is missing is one the automation has, only empty (counter-review G1),
 * not one it lacks (a step of page B). Empty counts as no value, as in the form and the backend.
 * Also before saving: the save line says first that switching will be locked (G14 review, H3).
 */
export function ownAdoptCheck<D extends OwnSource & { recipe: Recipe }>(
  draft: D | null,
  valuesOf: (draft: D) => Raw,
): AdoptCheck & { isEmpty: boolean } {
  if (!draft) return { isSame: false, missing: [], isEmpty: false };
  // Plain copies: the draft is reactive, and the core copies with structuredClone
  const check = checkAdopt({
    recipe: plainCopy(draft.recipe),
    values: valuesOf(draft),
    config: plainCopy(draft.originFlow),
  });
  // Among the automation's values, yet missing: it is there, only empty (`adoptValuesOf`)
  const isEmpty =
    check.missing.length > 0 && check.missing.every((key) => Object.hasOwn(draft.thingValues, key));
  return { ...check, isEmpty };
}

/**
 * The steps that leave the flow for a place for own steps, as the automation has them: each fixed
 * value at a place of the automation is the automation's again. A step that lost its place (all
 * its plain values were ingredients) has it only where an ingredient made fixed again kept the
 * automation's value (G14 review, H6). An `!input` and a formula stay for `slotValues`; a step of
 * page B stays as it is. "Ausgelöst durch" of the automation asks for the trigger IDs of now (Session
 * 108, finding 4); one of page B does already (Session 111, finding 1). Null when no step leaves.
 */
export function ownStepsAt(
  draft: OwnSource,
  {
    listPath,
    from,
    count,
  }: { listPath: readonly (string | number)[]; from: number; count: number },
): unknown[] | null {
  const at = listPath.join(".");
  const list = valueAt(draft.recipe.flow, at);
  if (!Array.isArray(list) || count === 0) return null;
  const ownPath = ownPathsOf(draft);
  const kept = keptValuesOf(draft);
  const renames = draft.idRenames ?? [];
  /** `key` and `holder`: what the value stands at, for the ID an "Ausgelöst durch" asks for. */
  const own = (node: unknown, path: string, key = "", holder: Raw = {}): unknown => {
    if (isInputRef(node) || isTemplate(node)) return plainCopy(node);
    const ofAutomation = (value: unknown): unknown =>
      renamedIn({ value: plainCopy(value), key, holder, renames });
    const origin = ownPath(path);
    if (origin === null && kept.has(path) && !holdsOwnParts(node)) {
      return ofAutomation(kept.get(path));
    }
    const value = origin === null ? undefined : valueAt(draft.originFlow, origin);
    if (value !== undefined && (isLeaf(node) || isLeaf(value)) && !holdsOwnParts(node)) {
      return ofAutomation(value);
    }
    if (Array.isArray(node)) return node.map((item, index) => own(item, join(path, index)));
    if (!isRecord(node)) return plainCopy(node);
    return Object.fromEntries(
      Object.entries(node).map(([name, item]) => [name, own(item, join(path, name), name, node)]),
    );
  };
  return list.slice(from, from + count).map((step, index) => own(step, join(at, from + index)));
}

/**
 * The value each ingredient made fixed again kept for switching over, by its places now (H6). Not
 * for a key an ingredient has again: its value is that ingredient's.
 */
function keptValuesOf(draft: OwnSource): Map<string, unknown> {
  const inUse = new Set(draft.recipe.ingredients.map((item) => item.key));
  const kept = new Map<string, unknown>();
  for (const [key, { paths }] of Object.entries(draft.was ?? {})) {
    if (inUse.has(key) || !Object.hasOwn(draft.thingValues, key)) continue;
    for (const path of paths) kept.set(path, draft.thingValues[key]);
  }
  return kept;
}

/**
 * A value as one place holds it: no mapping, no list of mappings. An empty list may be either; it
 * counts as a value only when the other side is one.
 */
function isLeaf(value: unknown): boolean {
  if (!Array.isArray(value)) return !isRecord(value);
  return value.length > 0 && !value.some((item) => isRecord(item) || Array.isArray(item));
}

/** An `!input` or a formula inside: parts of the blueprint, never replaced by a value. */
function holdsOwnParts(value: unknown): boolean {
  let found = false;
  walk(value, (item) => {
    if (isInputRef(item) || isTemplate(item)) found = true;
    return found ? false : undefined;
  });
  return found;
}
