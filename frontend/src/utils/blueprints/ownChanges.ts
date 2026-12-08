import { INGREDIENT_ROLE } from "@/core/blueprints/recipe";
import type { OwnDraft } from "@/stores/ownBlueprintStore";

/** One change of an own blueprint's draft, for the save line (later also the versions dialog). */
export type OwnChange =
  | { kind: "added" | "gone" | "fixed" | "required" | "optional" | "default" | "words"; name: string }
  | { kind: "renamed"; name: string; to: string }
  | { kind: "step"; op: string };

/**
 * What changed against the saved version, in the order the save line names it: ingredients first
 * (new, gone, fixed, role, name, default, words), then what happened to steps.
 */
export function ownChanges(draft: OwnDraft): OwnChange[] {
  const changes: OwnChange[] = [];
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
  for (const op of new Set(draft.ops)) changes.push({ kind: "step", op });
  return changes;
}
