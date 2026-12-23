import { ApiError } from "@/services/api";
import type { UpdatePlan } from "@/types/ownPlan";

import { nameNotice } from "./nameNotice";

/** vue-i18n's `t`, as far as the notices need it (with a count for plurals). */
export type Translate = (key: string, params: Record<string, unknown>, plural?: number) => string;

/**
 * Said before saving (owner 10.12.): the file holds something the draft is not based on (changed
 * outside or saved in a second tab: saving overwrites it, R36-1/2), the main file was changed
 * outside HomeAce (that state becomes a version of its own first), versions that drop out because
 * all together grow too large, the same save again that adds no version (0.17.3, Fund 3).
 */
export type PlanNotice = {
  kind: "behind" | "unchanged" | "outside" | "unreadable" | "names" | "dropping";
  icon: string;
  text: string;
};

export function planNotices({
  plan,
  t,
  baseHash = null,
}: {
  plan: UpdatePlan | null;
  t: Translate;
  /** The hash of the file the draft started from (`OwnDraft.baseHash`). */
  baseHash?: string | null;
}): PlanNotice[] {
  if (!plan) return [];
  const notices: PlanNotice[] = [];
  if (isBehind({ plan, baseHash })) {
    notices.push({ kind: "behind", icon: "mdi-alert-outline", text: t("save.remoteChanged", {}) });
  }
  if (isUnchanged(plan)) {
    const number = plan.unchanged;
    const text = t("blueprints.versions.unchanged", { number });
    notices.push({ kind: "unchanged", icon: "mdi-information-outline", text });
  }
  if (plan.outside !== null) {
    notices.push({
      kind: "outside",
      icon: "mdi-file-alert-outline",
      text: t("blueprints.versions.outsideChanged", { outside: plan.outside, next: plan.next }),
    });
  }
  if (plan.isUnreadable) {
    notices.push({
      kind: "unreadable",
      icon: "mdi-file-alert-outline",
      text: t("blueprints.versions.outsideUnreadable", {}),
    });
  }
  const names = nameNotice({ hints: plan.nameHints ?? [], t });
  if (names) notices.push(names);
  if (plan.dropping.length > 0) {
    const count = plan.dropping.length;
    notices.push({
      kind: "dropping",
      icon: "mdi-delete-clock-outline",
      text: t("blueprints.versions.dropping", { numbers: plan.dropping.join(", "), count }, count),
    });
  }
  return notices;
}

/**
 * Saving it adds no version: the newest one holds this recipe and note already (the server's rule,
 * `isSavedAlready`, asked by the plan). Nobody to pick in the dialog then (0.17.3, Fund 3).
 */
export const isUnchanged = (plan: UpdatePlan | null): boolean =>
  typeof plan?.unchanged === "number";

/** The toast after saving: who stays, or that the newest version holds it already (Fund 3). */
export function savedText({
  t,
  staying,
  unchanged,
}: {
  t: Translate;
  staying: number;
  unchanged: number | null;
}): string {
  if (unchanged !== null) return t("blueprints.own.savedUnchanged", { number: unchanged });
  if (staying === 0) return t("blueprints.own.saved", {});
  return t("blueprints.versions.savedStay", { count: staying }, staying);
}

/**
 * Notices above the save line: those about the file changed or unreadable outside only when no
 * dialog asks; "changed meanwhile" is the save line's own note, as in the other editors.
 */
export function footerNoticesOf({
  notices,
  hasDialog,
}: {
  notices: PlanNotice[];
  hasDialog: boolean;
}): PlanNotice[] {
  const isAsked = (notice: PlanNotice) => notice.kind === "outside" || notice.kind === "unreadable";
  return notices.filter((notice) => notice.kind !== "behind" && !(hasDialog && isAsked(notice)));
}

/**
 * Whether the owner was told that saving overwrites a file that cannot be read: only then may
 * saving do it (`allowUnreadable`). The dialog's notices count while it is open, never a newer
 * preview: the file may break in another tab meanwhile (counter-review G7).
 */
export function saysUnreadable(notices: readonly PlanNotice[]): boolean {
  return notices.some((notice) => notice.kind === "unreadable");
}

/**
 * The file holds another state than the one the draft started from: changed outside HomeAce or
 * saved in a second tab since (R36-1, R36-2). Unknown hashes say nothing. Nor does a file that holds
 * the draft already (`unchanged`, a save whose answer got lost): saving overwrites nothing (Fund 3).
 */
export function isBehind({
  plan,
  baseHash,
}: {
  plan: UpdatePlan | null;
  baseHash: string | null;
}): boolean {
  return Boolean(plan?.fileHash && baseHash && plan.fileHash !== baseHash) && !isUnchanged(plan);
}

/** Refusals because the file or its users changed since the plan: the plan is asked again. */
const ASK_AGAIN = new Set([
  "BLUEPRINT_VERSIONS_DROP_CHANGED",
  "BLUEPRINT_GOES_ALONG_MISSING",
  "BLUEPRINT_GOES_ALONG_REFUSED",
  "BLUEPRINT_CANNOT_STAY",
  "BLUEPRINT_SWITCH_REFUSED",
  "BLUEPRINT_OUTSIDE_UNREADABLE",
  "BLUEPRINT_ON_OTHER_VERSION",
]);

/** A save refused because the plan it was told is no longer the one the server makes. */
export function changedSincePlan(error: unknown): boolean {
  return error instanceof ApiError && ASK_AGAIN.has(error.messageId);
}

/** Whether two lists of notices say the same; saving without the dialog shows a new one first. */
export function sameNotices(a: readonly PlanNotice[], b: readonly PlanNotice[]): boolean {
  return a.length === b.length && a.every((notice, index) => notice.text === b[index]?.text);
}
