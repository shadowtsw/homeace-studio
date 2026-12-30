import type { UnfinishedStep } from "@/core/blueprints/recipe/unfinished";
import type { EntryKind } from "@/types/entry";

import { apiFetch, apiPost } from "./api";
import type { UnreadFlow } from "./dependenciesService";

export type CheckupKind =
  "standStill" | "gone" | "unavailable" | "failed" | "unused" | "stale" | "behind" | "nameInFile";

/** Why a blueprint flow stands still (backend `STAND_STILL_REASON`; `fixedOnly` since 0.17.3). */
export type StandStillReason =
  "missing" | "broken" | "unfinished" | "needsInput" | "refused" | "fixedOnly" | "unknown";

/** The blueprint behind it (its file name when it is missing) and why. */
export type StillBlueprint = {
  name: string;
  path: string;
  reason: StandStillReason;
  /** `unfinished`: the step of the blueprint that is not filled in. */
  step?: Pick<UnfinishedStep, "section" | "kind">;
  /** `refused`: HA's own words; `fixedOnly`: the ingredient a trigger reads. */
  detail?: string;
};

export type CheckupRef = { entityId: string; name: string | null; since: string | null };

export type CheckupFinding = {
  key: string;
  kind: CheckupKind;
  entityId: string;
  name: string;
  entryKind: EntryKind;
  refs: CheckupRef[];
  lastTriggered: string | null;
  isOn: boolean;
  /** failed: when the failed run started, and HA's error. */
  failedAt: string | null;
  error: string | null;
  /** A part of `error` was left out: it may hold the value of a password helper. */
  isErrorHidden?: true;
  /** standStill: the blueprint (its file name when it is missing) and why. */
  blueprint?: StillBlueprint;
  /** behind: the own blueprint (its main file), the version it runs on and the newest. */
  older?: { name: string; path: string; number: number; latest: number };
  /** nameInFile: the name the entry's file still says (0.17.3, question 4b). */
  fileName?: string;
};

export type CheckupOverview = {
  findings: CheckupFinding[];
  /** Disabled flows HomeAce Studio could not read; the card of unused helpers names them. */
  unread?: UnreadFlow[];
  ignoredCount: number;
  checkedAt: string;
};

export const CHECKUP_KINDS: readonly CheckupKind[] = [
  "standStill",
  "gone",
  "unavailable",
  "failed",
  "unused",
  "stale",
  "behind",
  "nameInFile",
];

/**
 * Kinds that are no fault: shown on their card, but not counted on "Durchsicht" and no banner on
 * the entry (an older blueprint version may stay, owner 07.12.; its head offers to move on).
 */
export const QUIET_CHECKUP_KINDS: ReadonlySet<CheckupKind> = new Set(["behind"]);

/**
 * Kinds without a banner on the entry: the quiet ones, and a name in the file that differs, which the
 * name field under "Eigenschaften" already offers to align (question 4).
 */
export const BANNERLESS_CHECKUP_KINDS: ReadonlySet<CheckupKind> = new Set([
  ...QUIET_CHECKUP_KINDS,
  "nameInFile",
]);

export function fetchCheckup(): Promise<CheckupOverview> {
  return apiFetch<CheckupOverview>({ path: "/checkup" });
}

export async function ignoreFinding(key: string): Promise<void> {
  await apiPost<null>({ path: "/checkup/ignore", body: { key } });
}

export async function restoreFindings(): Promise<void> {
  await apiFetch<null>({ path: "/checkup/ignore", options: { method: "DELETE" } });
}
