import type { CheckupCard } from "@/constants/checkup";
import type { DetailTab } from "@/constants/entries";
import type { BlueprintRef } from "@/services/blueprintsService";

/** Where a jump by link started: the detail, its name for "← …" and the tab it was on. */
export type TrailStep = {
  entityId: string;
  name: string;
  /** The tab to come back to; null where the detail has none (a new group's draft). */
  tab: DetailTab | null;
};

/** The card of the check-up or the blueprint an entry was opened from. */
export type PageStep = { card: CheckupCard } | { blueprint: BlueprintRef; name: string };

export type AnyStep = TrailStep | PageStep;

export function isEntryStep(step: AnyStep): step is TrailStep {
  return "entityId" in step;
}

/**
 * The trail with one more step on top. The same place does not stand there twice in a row, and only
 * the last card or blueprint counts: the one the user came from now.
 */
export function pushStep(trail: readonly AnyStep[], step: AnyStep): AnyStep[] {
  if (!isEntryStep(step)) return [...trail.filter(isEntryStep), step];

  const last = trail[trail.length - 1];
  const isSamePlace = last && isEntryStep(last) && last.entityId === step.entityId;
  return [...(isSamePlace ? trail.slice(0, -1) : trail), step];
}
