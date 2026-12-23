import type { Recipe } from "@/core/blueprints/recipe/recipe";
import type { BlueprintRef } from "@/services/blueprintsService";
import type { FreshDraft, OwnDraft } from "@/stores/ownBlueprintStore";
import { isSameData } from "@/utils/drafts";
import { plainCopy } from "@/utils/plainCopy";

import { openOps, PUT_BACK_OP, type FlowOp } from "./flowOps";

/**
 * A draft on its way to Home Assistant: how many of its `ops` go along, and those of them taken back
 * since ("Rückgängig" while it is saved). Gone when the draft started over meanwhile ("Verwerfen",
 * "Version N zurückholen"): then none of its steps was sent.
 */
export type OwnSending = { opCount: number; takenBack: FlowOp[] };

/** A draft that starts from `recipe`, read at `baseHash` (null for a new blueprint not saved yet). */
export function newOwnDraft(
  target: BlueprintRef | null,
  recipe: Recipe,
  baseHash: string | null = null,
): OwnDraft {
  return {
    target,
    baseHash,
    base: plainCopy(recipe),
    recipe: plainCopy(recipe),
    was: {},
    fallbacks: {},
    missing: [],
    ops: [],
  };
}

/** Whether an own blueprint's draft differs from the version it is based on. */
export const isOwnDirty = (draft: OwnDraft): boolean =>
  !isSameData(draft.recipe, draft.base) || openOps(draft).length > 0;

/** Marks the draft as being saved; answers what goes to Home Assistant, because it may go on. */
export function sendOwn(draft: OwnDraft): Recipe {
  draft.sending = { opCount: draft.ops.length, takenBack: [] };
  return plainCopy(draft.recipe);
}

/** What stays of a new blueprint's draft at the blueprint once its page closes. */
export const keptOwn = (draft: FreshDraft): OwnDraft => ({
  target: draft.target,
  base: draft.base,
  recipe: draft.recipe,
  was: draft.was,
  fallbacks: draft.fallbacks,
  missing: draft.missing,
  ops: draft.ops,
  savedOps: draft.savedOps,
  sending: draft.sending,
  baseHash: draft.baseHash,
});

/**
 * Home Assistant has saved `recipe`: the draft is based on it now. What was changed since sending
 * stays, as changes against that version (0.17.1, review finding 2). A deleted step taken back
 * meanwhile is gone in that version, so it is the next change: the save line calls it added.
 *
 * @returns Whether something was changed since sending.
 */
export function settleOwn(
  draft: OwnDraft,
  { recipe, fileHash }: { recipe: Recipe; fileHash: string | null },
): boolean {
  const { sending } = draft;
  draft.base = recipe;
  draft.baseHash = fileHash;
  draft.savedOps = sending?.opCount ?? 0;
  if (sending) {
    draft.ops = [...draft.ops, ...sending.takenBack.map((op) => PUT_BACK_OP[op] ?? op)];
    delete draft.restoredFrom;
  }
  delete draft.sending;

  return isOwnDirty(draft);
}
