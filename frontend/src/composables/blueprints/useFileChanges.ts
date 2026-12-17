import { computed, type ComputedRef } from "vue";
import { useI18n } from "vue-i18n";

import { useOwnChangeText } from "@/composables/blueprints/useOwnChangeText";
import { useVersionLines } from "@/composables/versions/useVersionLines";
import type { Recipe } from "@/core/blueprints/recipe/recipe";
import type { UpdatePlan } from "@/services/blueprintsService";
import type { OwnDraft } from "@/stores/ownBlueprintStore";
import {
  fileChanges,
  identityChanges,
  modeOf,
  type FileChange,
} from "@/utils/blueprints/ownChanges";
import { ingredientLines, namedFlow, placeNamesOf } from "@/utils/blueprints/recipeVersionLines";
import { isBehind } from "@/utils/blueprints/versionTargets";
import { alignLines, type VersionLine } from "@/utils/versions/compareLines";

/**
 * What saving an own blueprint changes against its file now, when the draft started from an older
 * state (R36-1: "Helligkeit 45 % → 30 %" for what the file had changed outside); the lines of the
 * tab "Versionen". Used by `useOwnSave` for the dialog "Für welche Automationen …".
 */
export function useFileChanges(ownDraft: ComputedRef<OwnDraft | null>) {
  const { t } = useI18n();
  const changeText = useOwnChangeText();
  const domain = computed(() => ownDraft.value?.recipe.domain ?? "automation");
  const { linesFor } = useVersionLines({
    entry: computed(() => ({ kind: domain.value, entityId: "" })),
  });

  /** A recipe as compare lines (as the tab "Versionen" compares), its mode always named. */
  function recipeLines(recipe: Recipe): VersionLine[] {
    const words = {
      title: t("blueprints.versions.compare.ingredient"),
      required: t("blueprints.window.required"),
      optional: (fallback: string) => t("blueprints.versions.compare.optional", { fallback }),
    };
    const valueText = (value: unknown): string => {
      if (value === undefined || value === null || value === "")
        return t("blueprints.card.nothing");
      return typeof value === "object" ? JSON.stringify(value) : String(value);
    };
    const flow = { ...namedFlow(recipe), mode: modeOf(recipe.flow) };
    return [
      ...linesFor(flow, { names: placeNamesOf(recipe) }),
      ...ingredientLines(recipe, { words, valueText }),
    ];
  }

  function fileChangeText(change: FileChange): string {
    if (change.kind === "changed") {
      const { title, from, to } = change;
      return t("blueprints.versions.target.changedLine", { title, from, to });
    }
    const key = change.kind === "added" ? "addedLine" : "removedLine";
    return t(`blueprints.versions.target.${key}`, { title: change.title, text: change.text });
  }

  /**
   * The card "Identität" first, then the lines of the compare view. Null while the draft is based
   * on what the file holds.
   */
  function changesAgainstFile(plan: UpdatePlan | null): string[] | null {
    const draft = ownDraft.value;
    if (!draft || !plan?.currentRecipe || !isBehind({ plan, baseHash: draft.baseHash })) {
      return null;
    }
    const now = plan.currentRecipe;
    const rows = alignLines({ older: recipeLines(now), newer: recipeLines(draft.recipe) });
    return [
      ...identityChanges(now, draft.recipe).map(changeText),
      ...fileChanges(rows).map(fileChangeText),
    ];
  }

  return { changesAgainstFile };
}
