import { computed } from "vue";

import type { SlotSteps } from "@/composables/blueprints/recipeMarks";
import { useFlowDisplayOptions } from "@/composables/blueprints/useRecipeFlow";
import { useOptionMarks } from "@/composables/flow/useOptionMarks";
import { useFlowUndoStore } from "@/stores/flowUndoStore";
import type { DisplayFlow, FlowChange } from "@/types/editor";
import {
  applyStepChange,
  laneBlocks,
  laneConfig,
  laneIdPrefix,
  slotListKey,
} from "@/utils/blueprints/slotSteps";
import { configPutBack } from "@/utils/flow/putBack";
import { deviceDomainsIn, toDisplayFlow } from "@/utils/flow/toDisplayFlow";
import { plainCopy } from "@/utils/plainCopy";

/** The start of the ids of the blueprint's triggers beside a place's own (`idFlow`). */
const AROUND = "around:";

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
  const flowUndo = useFlowUndoStore();
  /** The key of the place's steps, apart from the flow around it (folded blocks, "Rückgängig"). */
  const laneId = computed(() => `${slots?.flowId() ?? "lane"}#${slotKey()}`);
  const ingredient = computed(() => slots?.ingredientOf(slotKey()) ?? null);
  const listKey = computed(() => (ingredient.value ? slotListKey(ingredient.value) : null));
  const value = computed(() => slots?.valueOf(slotKey()));
  // Steps taken over from an automation may be device blocks: their words come from HA
  const { catalog, options } = useFlowDisplayOptions({
    domainsOf: () => (listKey.value ? deviceDomainsIn(laneConfig(listKey.value, value.value)) : []),
  });

  const shownFlow = computed<DisplayFlow | null>(() => {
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

  const displayFlow = useOptionMarks(shownFlow);

  const blocks = computed(() =>
    displayFlow.value && listKey.value
      ? laneBlocks(displayFlow.value[listKey.value], slotKey())
      : [],
  );
  const add = computed(() =>
    displayFlow.value && listKey.value ? displayFlow.value.add[listKey.value] : null,
  );

  /**
   * The flow the window of a trigger's ID reads (Session 109, gap 3): the blueprint's triggers before
   * the place's own, so "Diese ID hat schon …" names those as well, as in the flow editor. Their ids
   * get a mark of their own, so none is taken for a trigger of the place. Only a place for triggers:
   * the steps of another place are shown without the triggers of their flow.
   */
  const idFlow = computed<DisplayFlow | null>(() => {
    const shown = displayFlow.value;
    if (!shown || listKey.value !== "triggers") return null;
    const around = (slots?.triggersAround?.() ?? [])
      .filter((block) => !block.slot)
      .map((block) => ({ ...block, id: `${AROUND}${block.id}` }));
    return { ...shown, triggers: [...around, ...shown.triggers] };
  });

  /** The id a step has on the page. */
  const blockId = (id: string): string => laneIdPrefix(slotKey()) + id;

  /** One change of the editor saved as the place's new steps; a deleted step can come back. */
  function setSteps(change: FlowChange): void {
    const list = listKey.value;
    if (!slots || !list) return;
    const key = slotKey();
    const value = plainCopy(slots.valueOf(key));
    const steps = applyStepChange({ listKey: list, value, change });
    slots.set(key, steps);

    const [before, after] = [laneConfig(list, value), laneConfig(list, steps)];
    const putBack = configPutBack({
      change,
      before,
      after,
      read: () => laneConfig(list, slots.valueOf(key)),
      // Untouched since: as it stood, also a single step that is no list
      write: (config) =>
        slots.set(key, (config === before ? value : config[list]) as unknown[] | undefined),
    });
    const idPrefix = laneIdPrefix(key);
    flowUndo.changed({ flowId: laneId.value, change, now: after, putBack, idPrefix });
  }

  return { laneId, ingredient, catalog, displayFlow, idFlow, blocks, add, blockId, setSteps };
}
