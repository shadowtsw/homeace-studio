import { FIELD_KIND } from "@/core/blueprints/import/blueprintFormat";
import { defaultSteps, placesOf } from "@/core/blueprints/recipe/ownEdit";
import type { Recipe } from "@/core/blueprints/recipe/recipe";
import { valueAt } from "@/core/blueprints/import/tree";
import type { OwnVersionRow } from "@/services/blueprintsService";
import type { UpdatePlan, UpdatePlanRow } from "@/types/ownPlan";

import { nameNotice } from "./nameNotice";
import { haHints, isStuck, type HaHint } from "./stuckRows";

/**
 * What a new version means for one automation (dialog "Für welche Automationen soll Version N
 * gelten?", dummy versions 70, 72, 73). Never "von Hand geändert": blueprint automations keep only
 * their values (owner 06.12.).
 */
export const TARGET_HINT = {
  /** Nothing to look at. */
  fits: "fits",
  /** A required ingredient of the new version has no value here: it would stand still. */
  missing: "missing",
  /** An own value for an ingredient the new version no longer has: it loses its effect. */
  unused: "unused",
  /**
   * Own steps in a place the new version no longer has (0.17 point 6): they no longer run, and
   * moving drops them. Said apart from `unused`, louder: steps are work, not a setting.
   */
  lostSteps: "lostSteps",
  /**
   * A place for own steps new in this version and empty, where the version it runs on has fixed
   * steps (0.17-Fund 15, B): they no longer run there. Said like `lostSteps`.
   */
  emptiedSteps: "emptiedSteps",
  /** In a run right now: saving ends it. */
  running: "running",
  /** A kind of selector in the script's fields HA does not know: it goes along (0.17.3, Fund 93). */
  unknownKind: "unknownKind",
} as const;
export type TargetHint =
  | { kind: typeof TARGET_HINT.fits }
  | { kind: typeof TARGET_HINT.missing; names: string[] }
  | { kind: typeof TARGET_HINT.unused; names: string[] }
  | { kind: typeof TARGET_HINT.lostSteps; names: string[] }
  | { kind: typeof TARGET_HINT.emptiedSteps; names: string[] }
  | { kind: typeof TARGET_HINT.running }
  | { kind: typeof TARGET_HINT.unknownKind; names: string[] }
  | HaHint;

export type TargetRow = {
  entityId: string;
  /** The version it runs on now. */
  from: number;
  hints: TargetHint[];
  /**
   * False: the choice is fixed. A missing required value, or HA would not load it: never picked, so
   * nothing stands still (owner 07.12., E3 c); `goesAlong`: always picked.
   */
  canPick: boolean;
  /** Stands still now and cannot stay on the version so far (0.17.2, Fund 74). */
  goesAlong?: boolean;
};

/** Ingredient names by key; an unknown key stays as it is. */
function namesOf(keys: readonly string[], recipe: Recipe | null): string[] {
  return keys.map((key) => recipe?.ingredients.find((item) => item.key === key)?.name ?? key);
}

/**
 * The places for own steps of `next` that `was` does not have, empty by default, where `was` has
 * fixed steps (0.17-Fund 15): a step made a place with "Leer lassen" (B). A place added next to the
 * steps ("+ Aktion", A) takes nothing away: its list in `was` is one step shorter. When the lists
 * cannot be told apart, it is said (nothing silent).
 */
export function emptiedPlaces(next: Recipe | null, was: Recipe | null): string[] {
  if (!next || !was) return [];
  const known = new Set(was.ingredients.map((item) => item.key));
  return next.ingredients
    .filter((item) => item.field === FIELD_KIND.slot && !known.has(item.key))
    .filter((item) => defaultSteps(item).length === 0)
    .filter((item) =>
      placesOf(next, item.key).some((path) => {
        // `- sequence: !input key` stands in a list; a whole list is the input itself
        const isStep = path.endsWith(".sequence");
        const listPath = isStep ? path.split(".").slice(0, -2).join(".") : path;
        const before = valueAt(was.flow, listPath);
        if (!isStep) return !Array.isArray(before) || before.length > 0;
        const now = valueAt(next.flow, listPath);
        return !Array.isArray(before) || !Array.isArray(now) || before.length >= now.length;
      }),
    )
    .map((item) => item.key);
}

/**
 * One row per automation, in the given order. `next` names the missing ingredients, `before` the
 * unused ones (they are gone from `next`); `from` is the version each runs on.
 */
export function targetRows({
  plan,
  next,
  before,
  running,
}: {
  plan: readonly (UpdatePlanRow & { number: number })[];
  next: Recipe | null;
  before: (number: number) => Recipe | null;
  running: ReadonlySet<string>;
}): TargetRow[] {
  return plan.map((row) => {
    const hints: TargetHint[] = [];
    const was = before(row.number);
    const goesAlong = isStuck(row);
    const missing = namesOf(row.missing, next);
    hints.push(...haHints({ row, was, missing }));
    if (missing.length > 0 && !goesAlong) hints.push({ kind: TARGET_HINT.missing, names: missing });
    const isSlot = (key: string) =>
      was?.ingredients.some((item) => item.key === key && item.field === FIELD_KIND.slot) ?? false;
    const lost = row.unused.filter(isSlot);
    const unused = row.unused.filter((key) => !isSlot(key));
    if (lost.length > 0) hints.push({ kind: TARGET_HINT.lostSteps, names: namesOf(lost, was) });
    const emptied = emptiedPlaces(next, was);
    if (emptied.length > 0) {
      hints.push({ kind: TARGET_HINT.emptiedSteps, names: namesOf(emptied, next) });
    }
    if (unused.length > 0) hints.push({ kind: TARGET_HINT.unused, names: namesOf(unused, was) });
    if (running.has(row.entityId)) hints.push({ kind: TARGET_HINT.running });
    const unknownKinds = row.unknownKinds ?? [];
    if (unknownKinds.length > 0) hints.push({ kind: TARGET_HINT.unknownKind, names: unknownKinds });
    if (hints.length === 0) hints.push({ kind: TARGET_HINT.fits });
    const isFine = missing.length === 0 && (row.refusal ?? null) === null;
    const { entityId, number: from } = row;
    return {
      entityId,
      from,
      hints,
      canPick: isFine && !goesAlong,
      ...(goesAlong && { goesAlong }),
    };
  });
}

/**
 * Picked at the start: every row that can be, except one whose steps would stop (0.17 point 6, an
 * emptied place since 0.17-Fund 15):
 * left alone it keeps running them on its version; a click still picks it. One that stands still
 * goes along in any case.
 */
export function startPicks(rows: readonly TargetRow[]): Set<string> {
  const losesSteps = (row: TargetRow) =>
    row.hints.some(
      (hint) => hint.kind === TARGET_HINT.lostSteps || hint.kind === TARGET_HINT.emptiedSteps,
    );
  return new Set(
    rows
      .filter((row) => row.goesAlong || (row.canPick && !losesSteps(row)))
      .map((row) => row.entityId),
  );
}

/**
 * "Was sich ändert seit Version N": the notes of every version after `from` up to `to`, oldest
 * first; a jump over several versions sums them up (E3 c). Empty notes are left out.
 */
export function changesSince({
  versions,
  from,
  to,
}: {
  versions: readonly OwnVersionRow[];
  from: number;
  to: number;
}): string[] {
  return versions
    .filter((version) => version.number > from && version.number <= to)
    .map((version) => version.note.trim())
    .filter((note) => note !== "");
}

/** Values for moving onto a newer version: only ingredients it still has (the backend refuses others). */
export function valuesFor(
  values: Record<string, unknown>,
  recipe: Recipe,
): Record<string, unknown> {
  const keys = new Set(recipe.ingredients.map((item) => item.key));
  return Object.fromEntries(Object.entries(values).filter(([key]) => keys.has(key)));
}

/** vue-i18n's `t`, as far as the notices need it (with a count for plurals). */
export type Translate = (key: string, params: Record<string, unknown>, plural?: number) => string;

/**
 * Said before saving (owner 10.12.): the file holds something the draft is not based on (changed
 * outside or saved in a second tab: saving overwrites it, R36-1/2), the main file was changed
 * outside HomeAce (that state becomes a version of its own first), versions that drop out because
 * all together grow too large.
 */
export type PlanNotice = {
  kind: "behind" | "outside" | "unreadable" | "names" | "dropping";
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

/** Whether two lists of notices say the same; saving without the dialog shows a new one first. */
/**
 * The file holds another state than the one the draft started from: changed outside HomeAce or
 * saved in a second tab since (R36-1, R36-2). Unknown hashes say nothing.
 */
export function isBehind({
  plan,
  baseHash,
}: {
  plan: UpdatePlan | null;
  baseHash: string | null;
}): boolean {
  return Boolean(plan?.fileHash && baseHash && plan.fileHash !== baseHash);
}

export function sameNotices(a: readonly PlanNotice[], b: readonly PlanNotice[]): boolean {
  return a.length === b.length && a.every((notice, index) => notice.text === b[index]?.text);
}
