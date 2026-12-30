import { WAIT_BRANCH, WAIT_BRANCHES, type WaitBranch } from "@/core/flow/waitBranches";
import type { RunStep } from "@/services/tracesService";
import { asRecord, isRecord } from "@/utils/record";

/** What HA's step of a "Warten bis" says: which trigger came, and which of its lists ran after it. */

const INDEX = /^\d+$/;

/**
 * The number of the trigger a "Warten bis" step waited for, as HA counts them (those in a list one
 * after the other, like the triggers of an automation); null while it waits, after the time ran
 * out and when the run was stopped. HA keeps no step of its own per trigger, it files the trigger
 * on the wait step: `{ wait: { remaining, completed, trigger: { idx: "1", id, … } } }` (lab HA
 * 2025.8.0 and 2026.12.2).
 */
export function waitedTriggerIndex(step: RunStep): number | null {
  const idx = asRecord(asRecord(step.result?.wait).trigger).idx;
  const text = typeof idx === "number" ? String(idx) : idx;

  return typeof text === "string" && INDEX.test(text) ? Number(text) : null;
}

/**
 * The list HA runs after a wait (HA 2027.1): "Eingetreten" once what it waited for came, "Zeit
 * abgelaufen" once no second is left. HA names no choice as it does for an if. Null for any other
 * step, for a wait with neither list, and while it still waits (also beside a running "Gleichzeitig").
 */
export function waitBranchOf({
  raw,
  step,
}: {
  raw: unknown;
  step: RunStep | undefined;
}): WaitBranch | null {
  const wait = step?.result?.wait;
  if (!isRecord(wait) || !WAIT_BRANCHES.some((key) => key in asRecord(raw))) return null;
  if (wait.completed === true || isRecord(wait.trigger)) return WAIT_BRANCH.complete;

  return wait.remaining === 0 ? WAIT_BRANCH.timeout : null;
}
