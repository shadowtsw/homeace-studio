import { computed, inject } from "vue";
import { useI18n } from "vue-i18n";

import { FLOW_EDITING, FLOW_FOLDS, FLOW_TRIGGER_THINGS } from "@/composables/flow/flowEditing";
import type { DisplayBlock } from "@/types/editor";
import { isFoldable as canFold } from "@/utils/flow/foldState";
import { foldSummary } from "@/utils/flow/foldSummary";

/**
 * Folding of one flow block (0.17.0, Fund 16): whether it can fold, whether it is folded, and the
 * one line it shows then. FlowView provides the fold state; without it nothing folds.
 */
export function useBlockFold(block: () => DisplayBlock) {
  const { t } = useI18n();
  const folds = inject(FLOW_FOLDS, null);
  const editing = inject(FLOW_EDITING, null);
  // What the triggers watch, so a condition on the same thing does not say it again (Fund 23)
  const triggerThings = inject(FLOW_TRIGGER_THINGS, null);

  const isFoldable = computed(() => Boolean(folds) && canFold(block()));
  const isFolded = computed(() => isFoldable.value && Boolean(folds?.isFolded(block().id)));
  const foldLabel = computed(() =>
    isFolded.value ? t("flow.fold.expand") : t("flow.fold.collapse"),
  );
  /** Folded, the chips give way to the one line; the branches are hidden. */
  const shownChips = computed(() => (isFolded.value ? [] : block().chips));

  /**
   * "Wenn / Dann · Ereignistyp ist 1_short_release → Licht hell + 2 weitere" (dummy 88). A block with
   * a description of its own says only that (Fund 23, owner 14.12.); without one, the condition
   * leaves out the entity the triggers watch anyway.
   */
  const summaryText = computed(() => {
    if (!isFolded.value) return "";
    const isDescribing = editing?.describingId.value === block().id;
    if (block().description || isDescribing) return "";
    const { condition, first, more } = foldSummary(block(), triggerThings?.value);
    const step = first ?? t("flow.fold.nothing");
    const line = condition ? `${condition} → ${step}` : step;

    return more > 0 ? `${line} ${t("flow.fold.more", { count: more }, more)}` : line;
  });

  return { folds, isFoldable, isFolded, foldLabel, shownChips, summaryText };
}
