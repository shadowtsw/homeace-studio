import type { Raw } from "@/core/blueprints/import/tree";
import type { Recipe } from "@/core/blueprints/recipe/recipe";
import type { FlowChange } from "@/types/editor";
import {
  renamedSteps,
  triggerIdRenameOf,
  type TriggerIdRename,
} from "@/utils/flow/triggerIdRename";

import { markedFlow } from "./recipeFlow";

export type { TriggerIdRename } from "@/utils/flow/triggerIdRename";

/** Steps the draft of an own blueprint keeps besides its flow. */
type StepsBeside = {
  recipe: Recipe;
  /** Defaults that come back when a required place becomes optional again. */
  fallbacks: Record<string, unknown>;
  /** Made from an automation: its value per key, so its own steps for a place it fills. */
  thingValues?: Raw;
  /** The same: every rename so far, for steps of the automation that go into a place later. */
  idRenames?: TriggerIdRename[];
};

/**
 * A trigger of an own blueprint got another ID (Session 108, finding 4): the steps the flow view does
 * not show follow in the same change, the defaults of the places first. Left asking for the old ID
 * they would never run, and nothing would say so. The flow's own conditions follow by changes of
 * their own (`triggerIdChanges`).
 */
export function followTriggerId(
  draft: StepsBeside,
  { was, change }: { was: Recipe; change: FlowChange },
): void {
  const rename = triggerIdRenameOf({ config: markedFlow(was), change });
  if (!rename) return;

  const ingredients = draft.recipe.ingredients.map((item) =>
    item.default === undefined ? item : { ...item, default: renamedSteps(item.default, rename) },
  );
  draft.recipe = { ...draft.recipe, ingredients };
  draft.fallbacks = renamedValues(draft.fallbacks, rename);
  if (draft.thingValues) draft.thingValues = renamedValues(draft.thingValues, rename);
  if (draft.idRenames) draft.idRenames = [...draft.idRenames, rename];
}

/** Values by key; the keys are the user's, so only the values are read as steps. */
const renamedValues = (values: Raw, rename: TriggerIdRename): Raw =>
  Object.fromEntries(
    Object.entries(values).map(([key, value]) => [key, renamedSteps(value, rename)]),
  );
