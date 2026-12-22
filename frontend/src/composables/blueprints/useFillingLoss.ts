import { computed, type ComputedRef, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import { FIELD_KIND } from "@/core/blueprints/import/blueprintFormat";
import type { Raw } from "@/core/blueprints/import/tree";
import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import type { BlueprintRef } from "@/services/blueprintsService";
import { useBlueprintsStore } from "@/stores/blueprintsStore";
import type { FillingMove } from "@/types/blueprintVersions";
import { TARGET_HINT } from "@/utils/blueprints/versionTargets";

/** A note above the tiles; `kind` for `data-values-loss`. */
export type FillingLoss = { kind: "lostSteps" | "lostAsks"; text: string };

/**
 * "Wert eintragen …" (E3 c): which own steps stop once saving moves the automation onto the newest
 * version, said above the tiles before the click. Own steps in places the newest no longer has (0.17
 * point 6); own steps asking for a trigger ID the newest no longer has, as its row in the dialog said
 * (`lostAsks`, 0.17.3, Session 140 continued). Empty while not filling in.
 */
export function useFillingLoss({
  filling,
  stored,
  saved,
  ingredientOf,
}: {
  filling: Ref<FillingMove | null>;
  /** The file the automation runs on now. */
  stored: Ref<BlueprintRef | null>;
  /** Its stored values. */
  saved: Ref<Raw | null>;
  /** An ingredient of the newest version, null for one it no longer has. */
  ingredientOf: (key: string) => Ingredient | null;
}): ComputedRef<FillingLoss[]> {
  const { t } = useI18n();
  const blueprints = useBlueprintsStore();
  const quoted = (name: string) => t("blueprints.own.quoted", { name });
  const say = (key: string, params: Record<string, unknown>) =>
    t(`blueprints.versions.target.${key}`, params);

  // Moving leaves such steps behind (the state before stays a version of the automation)
  const lostSteps = computed(() => {
    const before = blueprints.readOf(stored.value);
    if (!filling.value || before?.status !== "ok" || !before.view.checked.isOk) return [];
    const old = before.view.checked.recipe;
    return Object.keys(saved.value ?? {})
      .filter((key) => !ingredientOf(key))
      .map((key) => old.ingredients.find((item) => item.key === key))
      .filter((item) => item?.field === FIELD_KIND.slot)
      .map((item) => quoted(item?.name ?? ""));
  });

  return computed(() => {
    const move = filling.value;
    if (!move) return [];
    const { number } = move;
    const notes: FillingLoss[] = [];
    if (lostSteps.value.length > 0) {
      const names = lostSteps.value.join(", ");
      notes.push({ kind: "lostSteps", text: say("lostStepsMove", { names, number }) });
    }
    for (const hint of move.hints) {
      if (hint.kind !== TARGET_HINT.lostAsks) continue;
      const names = hint.names.map(quoted).join(", ");
      const ids = hint.ids.map(quoted).join(", ");
      notes.push({ kind: "lostAsks", text: say("lostAsksMove", { names, ids, number }) });
    }
    return notes;
  });
}
