import { keysInUse } from "@/core/blueprints/recipe/ownEdit";
import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import type { Raw } from "@/core/blueprints/import/tree";
import type { FlowChange } from "@/types/editor";
import { FLOW_OP, opOf, type FlowOp } from "@/utils/blueprints/flowOps";
import { isSameData } from "@/utils/drafts";
import { getAtPath } from "@/utils/flow/configPath";
import { applyFlowChange } from "@/utils/flow/flowChanges";
import { hasNewIds, hasRoomFor, type PutBack } from "@/utils/flow/putBack";
import { putBackChange, removedPartOf, type RemovedPart } from "@/utils/flow/removedPart";
import { plainCopy } from "@/utils/plainCopy";

import { followPlaces } from "./followPlaces";
import { markedFlow, targetKeysOf, unmarkedFlow } from "./recipeFlow";

/** What the flow editor changes in the draft of an own blueprint; a new one has more. */
type DraftState = {
  recipe: Recipe;
  was: Record<string, { ingredient: Ingredient; paths: string[] }>;
  fallbacks: Record<string, unknown>;
  missing: string[];
  ops: FlowOp[];
  origins?: Record<string, string>;
  idRenames?: unknown[];
  thingValues?: Raw;
};

const STATE_KEYS = [
  "recipe",
  "was",
  "fallbacks",
  "missing",
  "ops",
  "origins",
  "idRenames",
  "thingValues",
] as const;

/** A plain copy of what the flow editor changes in a draft, to compare with or to go back to. */
export function ownState(draft: DraftState): DraftState {
  return plainCopy(
    Object.fromEntries(STATE_KEYS.map((key) => [key, draft[key]])),
  ) as unknown as DraftState;
}

/**
 * "Rückgängig" after "Löschen" in an own blueprint (0.17.1). Nothing changed since: the draft is
 * exactly the one before. Else only the part goes back into the draft as it is now, with the
 * ingredients that left with it, at their old places in the card.
 */
export function ownPutBack({
  draft,
  change,
  before,
  after,
}: {
  draft: DraftState;
  /** The change that removed it, and the draft before and after (`ownState`). */
  change: FlowChange;
  before: DraftState;
  after: DraftState;
}): PutBack {
  return ({ part }) => {
    const now = ownState(draft);
    const removed = removedPartOf(change);
    if (!removed) return null;
    const isUntouched = isSameData(now, after);
    const next = isUntouched
      ? { state: before, part: removed }
      : part && {
          state: withPartBack({ now, before, after, removed, part, op: opOf(change) }),
          part,
        };
    if (!next?.state) return null;
    Object.assign(draft, plainCopy(next.state));
    return { part: next.part, now: undefined };
  };
}

/** How often steps became a place for own steps, or a place became steps. */
const slotOps = ({ ops }: DraftState): number =>
  ops.filter((op) => op === FLOW_OP.slot || op === FLOW_OP.unslot).length;

type PartBack = {
  now: DraftState;
  before: DraftState;
  after: DraftState;
  /** Where the part was, and where it belongs now. */
  removed: RemovedPart;
  part: RemovedPart;
  op: FlowOp;
};

function withPartBack({ now, before, after, removed, part, op }: PartBack): DraftState | null {
  // The draft was thrown away or saved; steps became a place or a place steps: another list now
  if (!now.ops.includes(op) || slotOps(now) !== slotOps(after)) return null;

  const back = ingredientsBack({ now, before, after, removed });
  const raw = getAtPath({ root: before.recipe.flow, path: removed.path });
  const flows = { after: after.recipe.flow, now: now.recipe.flow };
  if (!back || hasNewIds({ value: raw, part, ...flows })) return null;

  const recipe = withIngredients({ recipe: now.recipe, before: before.recipe, back });
  // As the flow view shows it: a place for own steps is a step of its list
  const value = getAtPath({ root: markedFlow(before.recipe), path: removed.path });
  if (!hasRoomFor({ config: markedFlow(recipe), part })) return null;
  const next = { ...now, recipe };
  // Values known by their path follow the steps that move down
  followPlaces(next, (marked) => {
    const config = applyFlowChange({
      config: markedFlow(marked),
      change: putBackChange(part, value),
    });
    return { recipe: { ...marked, flow: unmarkedFlow(config, targetKeysOf(marked)) }, out: true };
  });
  return withKnownPlaces({ next, before, removed, part, op });
}

/** The ingredients the part needs that left since; null when one is another now, or fixed. */
function ingredientsBack({
  now,
  before,
  after,
  removed,
}: Pick<PartBack, "now" | "before" | "after" | "removed">): Ingredient[] | null {
  const part = getAtPath({ root: before.recipe.flow, path: removed.path });
  const needed = keysInUse({ ...before.recipe, flow: { part } });
  const back: Ingredient[] = [];
  for (const item of before.recipe.ingredients.filter(({ key }) => needed.has(key))) {
    const here = now.recipe.ingredients.find(({ key }) => key === item.key);
    const isLeft = !after.recipe.ingredients.some(({ key }) => key === item.key);
    // A new ingredient took its key
    if (here && isLeft && !isSameData(here, item)) return null;
    if (here) continue;
    // Made fixed since: its places have the value, this one would ask for it again
    if (item.key in now.was && !(item.key in before.was)) return null;
    back.push(item);
  }
  return back;
}

/** Each one behind the nearest ingredient that stood before it and is still there. */
function withIngredients({
  recipe,
  before,
  back,
}: {
  recipe: Recipe;
  before: Recipe;
  back: Ingredient[];
}): Recipe {
  const order = before.ingredients.map(({ key }) => key);
  const ingredients = [...recipe.ingredients];
  for (const item of back) {
    const keys = ingredients.map(({ key }) => key);
    ingredients.splice(placeAmong({ keys, order, key: item.key }), 0, item);
  }
  const sections = recipe.sections.map((section, index) => {
    const was = before.sections[index]?.inputs ?? [];
    const inputs = [...section.inputs];
    for (const { key } of back) {
      if (was.includes(key)) inputs.splice(placeAmong({ keys: inputs, order: was, key }), 0, key);
    }
    return { ...section, inputs };
  });
  return { ...recipe, ingredients, sections };
}

/** @example placeAmong({ keys: ["a", "d"], order: ["a", "b", "c", "d"], key: "c" }) // 1 */
function placeAmong({
  keys,
  order,
  key,
}: {
  keys: string[];
  order: string[];
  key: string;
}): number {
  const earlier = order.slice(0, order.indexOf(key)).filter((item) => keys.includes(item));
  const last = earlier.at(-1);
  return last === undefined ? 0 : keys.indexOf(last) + 1;
}

/** What the draft knew by path inside the part, at its place now; the save line forgets the delete. */
function withKnownPlaces({
  next,
  before,
  removed,
  part,
  op,
}: Pick<PartBack, "before" | "removed" | "part" | "op"> & { next: DraftState }): DraftState {
  const [from, to] = [removed.path.join("."), part.path.join(".")];
  const moved = (path: string): string[] =>
    path === from || path.startsWith(`${from}.`) ? [to + path.slice(from.length)] : [];
  const own = next.ops.lastIndexOf(op);
  const state = {
    ...next,
    missing: [...next.missing, ...before.missing.flatMap(moved)],
    ops: next.ops.filter((_item, index) => index !== own),
  };
  state.was = Object.fromEntries(
    Object.entries(next.was).map(([key, item]) => [
      key,
      { ...item, paths: [...item.paths, ...(before.was[key]?.paths ?? []).flatMap(moved)] },
    ]),
  );
  if (next.origins && before.origins) {
    const inside = Object.entries(before.origins).flatMap(([path, origin]) =>
      moved(path).map((at) => [at, origin] as const),
    );
    state.origins = { ...next.origins, ...Object.fromEntries(inside) };
  }
  return state;
}
