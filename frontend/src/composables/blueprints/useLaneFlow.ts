import { computed } from "vue";

import type { SlotSteps } from "@/components/blueprints/recipe/recipeMarks";
import { useFlowDisplayOptions } from "@/composables/blueprints/useRecipeFlow";
import type { DisplayFlow, FlowChange } from "@/types/editor";
import {
  applyStepChange,
  laneBlocks,
  laneConfig,
  laneIdPrefix,
  slotListKey,
} from "@/utils/blueprints/slotSteps";
import { deviceDomainsIn, toDisplayFlow } from "@/utils/flow/toDisplayFlow";

/**
 * The small flow of one place's own steps (`SlotLane`, 0.17 point 6): the place's value as a flow
 * of its own, its blocks as the page shows them, and the steps after a change. A step's id on the
 * page carries the place's key (`blockId`); folds, event lines and moves go by its place in the
 * steps and get `blockId` to find it on the page (review 16.12., findings 8–10).
 */
export function useLaneFlow({
  slotKey,
  slots,
}: {
  slotKey: () => string;
  slots: SlotSteps | null;
}) {
  const ingredient = computed(() => slots?.ingredientOf(slotKey()) ?? null);
  const listKey = computed(() => (ingredient.value ? slotListKey(ingredient.value) : null));
  const value = computed(() => slots?.valueOf(slotKey()));
  // Steps taken over from an automation may be device blocks: their words come from HA
  const { catalog, options } = useFlowDisplayOptions({
    domainsOf: () => (listKey.value ? deviceDomainsIn(laneConfig(listKey.value, value.value)) : []),
  });

  const displayFlow = computed<DisplayFlow | null>(() => {
    if (!listKey.value) return null;
    const { entityNames, ...rest } = options.value;
    return toDisplayFlow({
      ...rest,
      flow: {
        entityId: "",
        kind: "automation",
        config: laneConfig(listKey.value, value.value),
        entityNames,
        isEditable: true,
      },
    });
  });

  const blocks = computed(() =>
    displayFlow.value && listKey.value
      ? laneBlocks(displayFlow.value[listKey.value], slotKey())
      : [],
  );
  const add = computed(() =>
    displayFlow.value && listKey.value ? displayFlow.value.add[listKey.value] : null,
  );

  /** The id a step has on the page. */
  const blockId = (id: string): string => laneIdPrefix(slotKey()) + id;

  /** One change of the editor saved as the place's new steps. */
  function setSteps(change: FlowChange): void {
    if (!slots || !listKey.value) return;
    slots.set(slotKey(), applyStepChange({ listKey: listKey.value, value: value.value, change }));
  }

  return { ingredient, catalog, displayFlow, blocks, add, blockId, setSteps };
}
