import { computed, nextTick, type ComputedRef } from "vue";
import { useI18n } from "vue-i18n";

import { useRecipeFlow } from "@/composables/blueprints/useRecipeFlow";
import { FIELD_KIND } from "@/core/blueprints/import/blueprintFormat";
import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import { useBlueprintFillStore } from "@/stores/blueprintFillStore";
import type { BlockSection } from "@/types/editor";
import { slotSectionOf } from "@/utils/blueprints/fillCandidates";
import { hasLaneIn } from "@/utils/blueprints/slotLanes";
import { selfKindOf } from "@/utils/blueprints/slotTileDrop";

/** What a row of the list gets: why it cannot be taken, and the label of the open entry. */
export type RowBlock = { blockedWhy?: string; selfLabel?: string };

/**
 * The list column while a place for own steps is marked (0.17.0, Fund 21): it offers what can
 * become a step there, says what a click does, and a click puts the row at the end of the place.
 * A place the flow does not use, or uses only in a formula, says so and its rows stay pale with
 * that reason, the words of its tile (Fund 26, questions 1 and 2; rule `hasLaneIn`).
 */
export function useSlotList({
  ingredient,
  onAppend,
}: {
  ingredient: ComputedRef<Ingredient | null>;
  /** A click put something into the flow: on a phone the detail must come up to show it. */
  onAppend: () => void;
}) {
  const { t } = useI18n();
  const fillStore = useBlueprintFillStore();
  const { places } = useRecipeFlow(computed(() => fillStore.session?.recipe ?? null));

  const slotSection = computed<BlockSection | null>(() =>
    ingredient.value ? slotSectionOf(ingredient.value) : null,
  );
  const isSlot = computed(
    () => ingredient.value?.field === FIELD_KIND.slot && slotSection.value !== null,
  );
  const isUnused = computed(
    () => isSlot.value && !hasLaneIn(places.value, ingredient.value?.key ?? ""),
  );
  const unusedWhy = computed(() =>
    t("blueprints.fill.list.unused", { name: ingredient.value?.name ?? "" }),
  );
  /** What a click does, said before the click; or why nothing goes in. */
  const slotSay = computed(() =>
    isUnused.value
      ? unusedWhy.value
      : t("blueprints.fill.list.slot", { name: ingredient.value?.name ?? "" }),
  );

  /**
   * A row that cannot go in: every row of a place without a lane; the open entry itself (A4),
   * "diese Automation" and why. In its own place it would start itself; on any other tile it
   * says what dragging it there says (0.17.3, Fund 97: a click put it in without a word), and a
   * stored value that names it stays as it is.
   */
  function blockedOf(id: string): RowBlock {
    if (isSlot.value && isUnused.value) return { blockedWhy: unusedWhy.value };
    const own = fillStore.session?.entityId;
    if (!own || own !== id) return {};
    const kind = selfKindOf(own);
    const why = isSlot.value ? `blueprints.fill.list.selfWhy.${kind}` : `drag.why.tileSelf.${kind}`;
    return { blockedWhy: t(why), selfLabel: t(`blueprints.fill.list.self.${kind}`) };
  }

  /**
   * A click on a row does what dropping it at the end of the place does (Fund 21); while the flow
   * is folded, what letting go on the place's tile does (Fund 37, `slotEnds`).
   */
  async function appendStep(slotKey: string, entityId: string): Promise<void> {
    onAppend();
    if (fillStore.appendToSlot(slotKey, entityId)) return;
    await nextTick();
    fillStore.appendToSlot(slotKey, entityId);
  }

  return { slotSection, isSlot, isUnused, slotSay, blockedOf, appendStep };
}
