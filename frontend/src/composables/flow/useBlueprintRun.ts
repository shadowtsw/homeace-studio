import { computed, provide } from "vue";

import { FLOW_RUN_STATES } from "@/composables/flow/flowEditing";
import { useFlowTexts } from "@/composables/texts/useFlowTexts";
import type { Run } from "@/services/tracesService";
import { useBlueprintFillStore } from "@/stores/blueprintFillStore";
import { useEditorStore } from "@/stores/editorStore";
import { useTracesStore } from "@/stores/tracesStore";
import type { DisplayFlow } from "@/types/editor";
import { recipeDisplayFlow } from "@/utils/blueprints/recipeFlow";
import {
  blueprintRunStatesFor,
  ranAsBlueprint,
  type RunGap,
} from "@/utils/runs/blueprintRunStates";
import type { BlockRunState } from "@/utils/runs/runStates";

type UseBlueprintRunOptions = {
  entityId: () => string;
  /** The run shown on the flow ("Im Ablauf zeigen"); null without one. */
  run: () => Run | null;
  /** The entry's flow as HA runs it, filled in; null while it loads. */
  ranFlow: () => DisplayFlow | null;
};

/**
 * A run on the flow of an entry made from a blueprint (0.17.3, Fund 55): the page shows the
 * blueprint's flow (`BlueprintValuesView`), so the run goes onto those blocks, as far as they are
 * surely the steps HA ran (`blueprintRunStatesFor`). The flow view below takes the states from here
 * (`provideFlowContext`). Blocks without a sure step stay without a mark, and `gap` says so for the
 * bar above the flow.
 */
export function useBlueprintRun({ entityId, run, ranFlow }: UseBlueprintRunOptions) {
  const editorStore = useEditorStore();
  const fillStore = useBlueprintFillStore();
  const traces = useTracesStore();
  const flowTexts = useFlowTexts();

  /** The recipe the values view shows for this entry; only read while a run is on the flow. */
  const recipe = computed(() => {
    const session = fillStore.session;
    const isShown = session?.isEntry && session.entityId === entityId();
    return run() && isShown ? session.recipe : null;
  });
  // The blocks of the page, for their ids and places only: no names, no HA words
  const flow = computed(() =>
    recipe.value
      ? recipeDisplayFlow({
          recipe: recipe.value,
          entityNames: {},
          catalog: null,
          texts: flowTexts.value,
        })
      : null,
  );

  const shown = computed(() => {
    const current = run();
    const ran = ranFlow();
    const config = editorStore.flow?.config;
    if (!current || !recipe.value || !flow.value || !ran || !config) return null;
    // A run of an older flow (another version, other values) or on unsaved values marks nothing;
    // the bar says why
    if (traces.fitOf(current) !== "current") return null;

    if (!ranAsBlueprint({ blueprint: recipe.value.flow, ran: config })) {
      return { states: new Map<string, BlockRunState>(), isComplete: false, isFitting: false };
    }
    return {
      ...blueprintRunStatesFor({
        run: current,
        flow: flow.value,
        blueprint: recipe.value.flow,
        ranFlow: ran,
      }),
      isFitting: true,
    };
  });

  const states = computed(() => shown.value?.states ?? null);
  const gap = computed<RunGap | null>(() => {
    if (!shown.value || shown.value.isComplete) return null;
    return shown.value.isFitting ? "places" : "all";
  });

  provide(FLOW_RUN_STATES, states);

  return { flow, states, gap };
}
