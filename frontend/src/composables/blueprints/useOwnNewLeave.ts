import { ref, type ComputedRef } from "vue";

import { CATEGORY_FILTER } from "@/constants/entries";
import { useBlueprintsStore } from "@/stores/blueprintsStore";
import { useOwnBlueprintStore, type FreshDraft } from "@/stores/ownBlueprintStore";
import { useStudioStore } from "@/stores/studioStore";

/**
 * Leaving the page of a new own blueprint (0.17 scene B): back to the automation it came from, or
 * to the new blueprint under "Blueprints → Eigene". Work not in HA yet is asked about first
 * (`isLeaving` opens the dialog); once in HA, nothing is lost by going.
 */
export function useOwnNewLeave({
  draft,
  isKept,
  back,
}: {
  draft: ComputedRef<FreshDraft | null>;
  /** Saved, or saved and changed on: leaving loses nothing. */
  isKept: ComputedRef<boolean>;
  /** Back to the automation it came from. */
  back: (entityId: string) => void;
}) {
  const own = useOwnBlueprintStore();
  const blueprints = useBlueprintsStore();
  const studio = useStudioStore();
  const isLeaving = ref(false);

  function done(): void {
    const entityId = draft.value?.from.entityId ?? "";
    own.dropFresh();
    back(entityId);
  }

  function leave(): void {
    if (isKept.value) done();
    else isLeaving.value = true;
  }

  function drop(): void {
    isLeaving.value = false;
    done();
  }

  /** The new blueprint under "Blueprints → Eigene". */
  function openBlueprint(): void {
    const target = draft.value?.savedAs;
    if (!target) return;
    own.dropFresh();
    blueprints.pick(target);
    studio.selectCategory(CATEGORY_FILTER.blueprints);
    studio.selectEntry(null);
  }

  return { isLeaving, leave, drop, done, openBlueprint };
}
