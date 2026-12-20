import type { BlueprintDomain } from "@/core/blueprints/import/blueprintFormat";
import { INGREDIENT_ROLE } from "@/core/blueprints/recipe/recipe";
import { ownSourceUrl } from "@/core/blueprints/recipe/identity";
import type { Raw } from "@/core/blueprints/import/tree";
import type { IdentityField, OwnDraft } from "@/stores/ownBlueprintStore";
import type { LineRow } from "@/utils/versions/compareLines";

import { openOps } from "./flowOps";

/** One change of an own blueprint's draft, for the save line (later also the versions dialog). */
export type OwnChange =
  | {
      kind: "added" | "gone" | "fixed" | "required" | "optional" | "default" | "words";
      name: string;
    }
  | { kind: "renamed"; name: string; to: string }
  | { kind: "step"; op: string }
  /** The ingredients stand in another order (0.17.0, Fund 22). */
  | { kind: "order" }
  /** The row "Wird sie erneut ausgelöst …": the mode the file has now. */
  | { kind: "mode"; domain: BlueprintDomain; to: string }
  /** A field of the card "Identität" (name, explanation, author, source). */
  | { kind: "identity"; field: IdentityField };

const IDENTITY_FIELDS: readonly IdentityField[] = ["name", "description", "author", "sourceUrl"];

/**
 * What changed against the saved version, in the order the save line names it: the card
 * "Identität" first, then ingredients (new, gone, fixed, role, name, default, words), then the
 * mode, then what happened to steps.
 */
export function ownChanges(draft: OwnDraft): OwnChange[] {
  const changes: OwnChange[] = identityChanges(draft.base, draft.recipe);
  const before = new Map(draft.base.ingredients.map((item) => [item.key, item]));
  const now = new Map(draft.recipe.ingredients.map((item) => [item.key, item]));

  for (const item of draft.recipe.ingredients) {
    const old = before.get(item.key);
    if (!old) {
      changes.push({ kind: "added", name: item.name });
      continue;
    }
    if (old.name !== item.name) changes.push({ kind: "renamed", name: old.name, to: item.name });
    if (old.role !== item.role) {
      changes.push({
        kind: item.role === INGREDIENT_ROLE.required ? "required" : "optional",
        name: item.name,
      });
    } else if (JSON.stringify(old.default) !== JSON.stringify(item.default)) {
      changes.push({ kind: "default", name: item.name });
    }
    if (old.description !== item.description) changes.push({ kind: "words", name: item.name });
  }
  for (const old of draft.base.ingredients) {
    if (now.has(old.key)) continue;
    changes.push({ kind: draft.was[old.key] ? "fixed" : "gone", name: old.name });
  }
  if (isReordered(draft)) changes.push({ kind: "order" });
  const mode = modeOf(draft.recipe.flow);
  if (mode !== modeOf(draft.base.flow)) {
    changes.push({ kind: "mode", domain: draft.recipe.domain, to: mode });
  }
  for (const op of new Set(openOps(draft))) changes.push({ kind: "step", op });
  return changes;
}

/** The ingredients both versions have stand in another order now (new and gone ones do not count). */
function isReordered(draft: OwnDraft): boolean {
  const before = draft.base.ingredients.map((item) => item.key);
  const now = draft.recipe.ingredients.map((item) => item.key);
  const both = (keys: string[], other: string[]) => keys.filter((key) => other.includes(key));
  return both(before, now).join("|") !== both(now, before).join("|");
}

/** The fields of the card "Identität" that differ, in the card's order. */
export function identityChanges(before: OwnDraft["recipe"], now: OwnDraft["recipe"]): OwnChange[] {
  return IDENTITY_FIELDS.filter(
    (field) => identityValue(before, field) !== identityValue(now, field),
  ).map((field) => ({ kind: "identity", field }));
}

/**
 * One line of what saving changes against the file as it is now (R36-1): a line whose content
 * changed, with the parts both share named once on the left ("Flur · Helligkeit 45 %" → "30 %"),
 * or a line only one side has.
 */
export type FileChange =
  | { kind: "changed"; title: string; from: string; to: string }
  | { kind: "added" | "removed"; title: string; text: string };

/** How the compare view separates the chips of one line. */
const PART_SEPARATOR = " · ";

/** The compare rows (file now left, draft right) as change lines; unchanged rows say nothing. */
export function fileChanges(rows: readonly LineRow[]): FileChange[] {
  return rows.flatMap((row): FileChange[] => {
    if (row.change === "same") return [];
    if (row.older && row.newer) {
      return [
        { kind: "changed", title: row.newer.title, ...shortDiff(row.older.text, row.newer.text) },
      ];
    }
    const line = row.newer ?? row.older;
    if (!line) return [];
    return [{ kind: row.newer ? "added" : "removed", title: line.title, text: line.text }];
  });
}

/**
 * The old text whole, the new one from where it starts to differ: shared parts at the start stay
 * on the left only, shared parts at the end are left out, and so are the words a changed part
 * starts with on both sides ("Helligkeit 45 %" → "30 %"). A side with nothing left keeps its text.
 */
function shortDiff(from: string, to: string): { from: string; to: string } {
  const older = from.split(PART_SEPARATOR);
  const newer = to.split(PART_SEPARATOR);
  let lead = 0;
  while (lead < older.length && lead < newer.length && older[lead] === newer[lead]) lead++;
  let trail = 0;
  while (
    trail < older.length - lead &&
    trail < newer.length - lead &&
    older[older.length - 1 - trail] === newer[newer.length - 1 - trail]
  ) {
    trail++;
  }
  const oldRest = older.slice(lead, older.length - trail);
  const newRest = newer.slice(lead, newer.length - trail);
  if (oldRest.length === 0 || newRest.length === 0) return { from, to };

  const oldWords = oldRest.join(PART_SEPARATOR).split(" ");
  const newWords = newRest.join(PART_SEPARATOR).split(" ");
  let same = 0;
  while (
    same < oldWords.length - 1 &&
    same < newWords.length - 1 &&
    oldWords[same] === newWords[same]
  ) {
    same++;
  }
  const shown = [...older.slice(0, lead), oldWords.join(" ")].join(PART_SEPARATOR);
  return { from: shown, to: newWords.slice(same).join(" ") };
}

/** What HA does when the flow has no `mode`. */
const DEFAULT_MODE = "single";

/** The mode a flow runs with: its own, else HA's default. */
export function modeOf(flow: Raw): string {
  return typeof flow.mode === "string" ? flow.mode : DEFAULT_MODE;
}

/** A field as it is saved: the source in its stored form, so a cut query is no change of its own. */
function identityValue(recipe: OwnDraft["recipe"], field: IdentityField): string {
  return field === "sourceUrl"
    ? (ownSourceUrl(recipe.sourceUrl) ?? recipe.sourceUrl)
    : recipe[field];
}
