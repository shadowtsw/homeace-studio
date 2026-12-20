import type { Recipe } from "@/core/blueprints/recipe/recipe";
import { catalogNeeds } from "@/core/blueprints/recipe/stepNeeds";
import { unfinishedSteps, type UnfinishedStep } from "@/core/blueprints/recipe/unfinished";
import type { EditorCatalog } from "@/types/editor";

/**
 * The steps of an own blueprint that are not filled in (0.17.2, Fund 73): the rule of core, for the
 * kinds HA describes itself with HA's catalog. Without a catalog those kinds say nothing.
 */
export function unfinishedOf(recipe: Recipe, catalog: EditorCatalog | null): UnfinishedStep[] {
  return unfinishedSteps(recipe, { describedNeeds: catalogNeeds(catalog) });
}

/** A step's title as its block has it in the flow: "Template", "Zustand ist", "Licht eingeschaltet". */
export function stepTitle({
  step: { section, kind },
  titles,
  catalog,
}: {
  step: Pick<UnfinishedStep, "section" | "kind">;
  titles: Readonly<Record<string, string>>;
  catalog: EditorCatalog | null;
}): string {
  // A wait by a formula is a "Warten", too
  const known = kind === "wait_template" ? "wait" : kind;
  const own = titles[`${known}_${section}`] ?? titles[known];
  if (own !== undefined || section === "action" || !catalog) return own ?? kind;
  return (section === "trigger" ? catalog.triggers : catalog.conditions)[kind]?.name ?? kind;
}
