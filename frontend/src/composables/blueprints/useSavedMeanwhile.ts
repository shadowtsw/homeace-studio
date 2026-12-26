import { watch, type ComputedRef } from "vue";

import type { BlueprintListRow } from "@/services/blueprintsService";
import { useBlueprintsStore } from "@/stores/blueprintsStore";
import { useBlueprintVersionsStore } from "@/stores/blueprintVersionsStore";
import type { UpdatePlan } from "@/types/ownPlan";
import { isUnchanged } from "@/utils/blueprints/planNotices";

/**
 * A save of an own blueprint whose answer got lost (0.17.3, Fund 3): once the plan says the newest
 * version holds the draft already (`unchanged`) and names a newer one than the head shows, the page
 * reads what it reads after every save, the file and the versions. Reading only the versions made
 * the tab "Versionen" compare the new hash with the old file: "Die Datei wurde außerhalb von HomeAce
 * geändert." (counter-review of Session 215, finding 1).
 */
export function useSavedMeanwhile({
  preview,
  row,
  currentNumber,
}: {
  preview: ComputedRef<UpdatePlan | null>;
  row: ComputedRef<BlueprintListRow | null>;
  /** The version the head shows. */
  currentNumber: ComputedRef<number>;
}): void {
  const blueprints = useBlueprintsStore();
  const versions = useBlueprintVersionsStore();

  watch(preview, (plan) => {
    const current = row.value;
    if (!current || !isUnchanged(plan) || plan?.unchanged === currentNumber.value) return;
    const reads = [blueprints.read(current, { force: true }), versions.load(current)];
    void Promise.all(reads).catch(() => undefined);
  });
}
