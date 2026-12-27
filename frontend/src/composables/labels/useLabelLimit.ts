import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { LABELS_MAX, labelsFit } from "@/core/labels/limits";

/**
 * The most labels HomeAce gives one entry or entity (the backend refuses more), said before the
 * click like the scene limit (useSceneLimit): at 50 labels, adding one is dimmed in the label
 * picker and a click says "Höchstens 50 Labels pro Eintrag."; taking one away always works, also
 * for one that got more than 50 in HA. The rule of the backend (core `labelsFit`): at most 50, or not
 * more than it has in HA, so one with 60 from HA can lose two and take one of them back.
 */
export function useLabelLimit() {
  const { t } = useI18n();
  const reason = computed(() => t("labels.full", { max: LABELS_MAX }));

  /**
   * Why one more label cannot go to something that has these labels ticked, or null.
   *
   * @param countInHa - How many it has in HA; missing: as many as are ticked (several entries, each
   *   with its labels from HA, or something new).
   */
  function blockedFor(labelIds: readonly string[], countInHa?: number): string | null {
    const count = new Set(labelIds).size;
    return labelsFit({ next: count + 1, current: countInHa ?? count }) ? null : reason.value;
  }

  /**
   * For several at once: why `labelId` (null: a new label) cannot go to all of them, because one
   * that does not have it yet is full; null when it can.
   */
  function blockedForAny({
    labelId,
    labelIdsOf,
  }: {
    labelId: string | null;
    labelIdsOf: readonly (readonly string[])[];
  }): string | null {
    const isFull = labelIdsOf.some(
      (labelIds) =>
        (labelId === null || !labelIds.includes(labelId)) && blockedFor(labelIds) !== null,
    );
    return isFull ? reason.value : null;
  }

  return { blockedFor, blockedForAny };
}
