import { INGREDIENT_ROLE } from "@/core/blueprints/recipe";
import { ownSourceUrl } from "@/core/blueprints/identity";
import type { IdentityField, OwnDraft } from "@/stores/ownBlueprintStore";

/** One change of an own blueprint's draft, for the save line (later also the versions dialog). */
export type OwnChange =
  | {
      kind: "added" | "gone" | "fixed" | "required" | "optional" | "default" | "words";
      name: string;
    }
  | { kind: "renamed"; name: string; to: string }
  | { kind: "step"; op: string }
  /** A field of the card "Identität" (name, explanation, author, source). */
  | { kind: "identity"; field: IdentityField };

const IDENTITY_FIELDS: readonly IdentityField[] = ["name", "description", "author", "sourceUrl"];

/**
 * What changed against the saved version, in the order the save line names it: the card
 * "Identität" first, then ingredients (new, gone, fixed, role, name, default, words), then what
 * happened to steps.
 */
export function ownChanges(draft: OwnDraft): OwnChange[] {
  const changes: OwnChange[] = [];
  for (const field of IDENTITY_FIELDS) {
    if (identityValue(draft.base, field) !== identityValue(draft.recipe, field)) {
      changes.push({ kind: "identity", field });
    }
  }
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

/** A field as it is saved: the source in its stored form, so a cut query is no change of its own. */
function identityValue(recipe: OwnDraft["recipe"], field: IdentityField): string {
  return field === "sourceUrl"
    ? (ownSourceUrl(recipe.sourceUrl) ?? recipe.sourceUrl)
    : recipe[field];
}
