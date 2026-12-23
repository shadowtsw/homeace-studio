import type { PlaceAsk, PlanWhy } from "@/types/ownPlan";

import { apiPost } from "./api";
import type { BlueprintSummary } from "./blueprintsService";

/** One automation on the blueprint "Bisherige ersetzen …" would replace (0.17.3, Fund 82). */
export type ReplaceRow = {
  entityId: string;
  /** Required ingredients of the new text it has no value for, by key. */
  missing: string[];
  /** HA's reason it would not load it with the new text; null when it would or a value is missing. */
  refusal: string | null;
  /** When HomeAce found the refusal itself: the browser says it in its words. */
  why?: PlanWhy;
  /**
   * Places whose own steps ask for a trigger ID the new text lacks: HA loads it, the steps never run
   * again. A hint, it does not stand still.
   */
  lostAsks?: PlaceAsk[];
  /**
   * Own values for ingredients the new text no longer has: HA loads it and ignores them. `isPlace`:
   * a place for own steps, which never run again. `name`: what the blueprint so far calls it. A hint.
   */
  unused?: { key: string; name: string; isPlace: boolean }[];
  /**
   * HomeAce cannot read the blueprint so far: nobody knows which own value is a place for own steps
   * and which trigger IDs they ask for (`lostAsks` is never there then, `unused` names keys).
   */
  isOldUnread?: true;
};

/** Stands still after replacing: a value is missing or HA would not load it. */
export const isStillAfter = (row: ReplaceRow): boolean =>
  row.missing.length > 0 || row.refusal !== null;

/**
 * Saves a checked text from outside; the backend checks it again. Replacing (`allowOverride`) names
 * the automations the dialog said would stand still (`allowStill`); one more refuses it.
 */
export function importBlueprint(options: {
  text: string;
  path: string;
  allowOverride: boolean;
  sourceUrl: string | null;
  allowStill?: string[];
}): Promise<BlueprintSummary> {
  return apiPost<BlueprintSummary>({
    path: "/blueprints/import",
    body: {
      text: options.text,
      path: options.path,
      allowOverride: options.allowOverride,
      ...(options.sourceUrl ? { sourceUrl: options.sourceUrl } : {}),
      ...(options.allowStill ? { allowStill: options.allowStill } : {}),
    },
  });
}

/** What replacing the blueprint at `path` with this text does to each automation on it. */
export function planReplace(options: { text: string; path: string }): Promise<ReplaceRow[]> {
  return apiPost<ReplaceRow[]>({ path: "/blueprints/import/plan", body: options });
}
