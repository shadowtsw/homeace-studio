import type { Recipe } from "@/core/blueprints/recipe/recipe";
import type { OwnDraft } from "@/stores/ownBlueprintStore";
import { isSameData } from "@/utils/drafts";
import { plainCopy } from "@/utils/plainCopy";

import { openOps } from "./flowOps";

/** What of a draft goes to Home Assistant with a save; kept, because the draft may go on. */
export type SentOwn = { recipe: Recipe; opCount: number; restoredFrom: number | undefined };

/** Whether an own blueprint's draft differs from the version it is based on. */
export const isOwnDirty = (draft: OwnDraft): boolean =>
  !isSameData(draft.recipe, draft.base) || openOps(draft).length > 0;

export const sentOwn = (draft: OwnDraft): SentOwn => ({
  recipe: plainCopy(draft.recipe),
  opCount: draft.ops.length,
  restoredFrom: draft.restoredFrom,
});

/**
 * Home Assistant has saved `sent`: the draft is based on it now. What was changed since sending
 * stays, as changes against that version (0.17.1, review finding 2).
 *
 * @returns Whether something was changed since sending.
 */
export function settleOwn(
  draft: OwnDraft,
  { sent, fileHash }: { sent: SentOwn; fileHash: string | null },
): boolean {
  draft.base = sent.recipe;
  draft.baseHash = fileHash;
  // Fewer than sent: another version was brought back meanwhile, none of its steps was sent
  draft.savedOps = draft.ops.length < sent.opCount ? 0 : sent.opCount;
  if (draft.restoredFrom === sent.restoredFrom) delete draft.restoredFrom;

  return isOwnDirty(draft);
}
