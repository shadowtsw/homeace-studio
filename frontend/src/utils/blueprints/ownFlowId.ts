import type { FreshDraft, OwnDraft } from "@/stores/ownBlueprintStore";

import { blueprintKey } from "./blueprintList";

const isFresh = (draft: OwnDraft): draft is FreshDraft => "from" in draft;

/**
 * The key an own blueprint's flow is shown under (folded blocks, "Rückgängig"): the blueprint's
 * own, for a new one the automation it is made from.
 *
 * @example ownFlowId(draft) // "automation:homeace/hall.yaml", "new:automation.hall"
 */
export function ownFlowId(draft: OwnDraft): string {
  if (isFresh(draft)) return `new:${draft.from.entityId}`;
  return draft.target ? blueprintKey(draft.target) : "";
}
