import { defineStore } from "pinia";
import { computed, ref, shallowRef, watch } from "vue";

import { DETAIL_KIND } from "@/constants/detailCache";
import { isGone } from "@/services/api";
import { fetchRunHistory, keepRuns, type Run, type RunHistory } from "@/services/tracesService";
import type { Flow } from "@/types/editor";
import { isSameConfig } from "@/utils/drafts";
import { isSameBlocks, runFitOf, type RunFit } from "@/utils/runs/runFit";

import { useDraftsStore } from "./draftsStore";
import { useEditorStore } from "./editorStore";
import { useDetailCacheStore } from "./detailCacheStore";
import { createFreshLoadOf } from "./freshLoadOf";
import { createRemembered } from "./remembered";

/**
 * Runs of the open automation or script; reloaded when the entry or HA changes. Whether a run may
 * go onto the blocks shown now is `fitOf` (0.17.3).
 */
export const useTracesStore = defineStore("traces", () => {
  const editorStore = useEditorStore();
  const drafts = useDraftsStore();
  const current = ref<RunHistory | null>(null);
  const hasError = ref(false);
  /** The run the flow shows on its blocks ("Im Ablauf zeigen"); null shows the plain flow. */
  const shownRunId = ref<string | null>(null);
  /** Counts each "Im Ablauf zeigen": the folded blocks a run reached open once per showing. */
  const showings = ref(0);
  /** The shown run was not picked now: its tab came back with it, and no block opens for it again. */
  const isShownAgain = ref(false);
  const remembered = createRemembered<RunHistory>({
    kind: DETAIL_KIND.runs,
    load: () => reading.refresh(),
  });
  const reading = createFreshLoadOf({
    read: async (entityId) => {
      const request = remembered.ask(entityId);
      const history = await fetchRunHistory(entityId);
      return () => {
        current.value = remembered.keep(request, history);
        hasError.value = false;
      };
    },
    onError: (error) => {
      if (!isGone(error)) console.error("Loading the run history failed", error);
      const after = remembered.fail(reading.wanted(), error);
      if (after === "dropped") current.value = null;
      hasError.value = after !== "kept";
    },
  });
  const { isLoading, loadIfOwed } = reading;

  function load(entityId: string | null): Promise<void> {
    if (current.value?.entityId !== entityId) current.value = remembered.open(entityId);
    // Not while the first answer for this entry is on its way: a run may wait for it (`showAgain`)
    if (entityId && reading.wanted() !== entityId) shownRunId.value = null;
    hasError.value = false;
    return reading.load(entityId);
  }

  /** After a change in HA, quietly (a run that was running may be done now). */
  const refresh = (): Promise<void> => load(reading.wanted());

  /**
   * A run of this entry started or ended (live message "run"): its runs reload quietly, if they are
   * the open ones. A running run becomes done, a new one appears; "Im Ablauf zeigen" follows.
   */
  function refreshRuns(entityId: string): Promise<void> {
    return reading.wanted() === entityId ? refresh() : Promise.resolve();
  }

  /** Some entries were switched: a script that ran says so only that way. */
  function refreshOf(entityIds: readonly string[]): void {
    const wanted = reading.wanted();
    if (wanted && entityIds.includes(wanted)) void refresh();
  }

  /**
   * Another entry is shown: the runs loaded are let go, so neither the minute, a run of it nor a
   * failed try asks HA about them. Coming back, they stand there from before until HA has answered.
   */
  function leave(shownId: string | null): void {
    if (reading.wanted() !== shownId) void load(null);
  }

  /** Errors go to the caller. */
  async function keepMore({ entityId, count }: { entityId: string; count: number }): Promise<void> {
    await keepRuns({ entityId, count });
    await refreshRuns(entityId);
  }

  function showOnFlow(runId: string | null): void {
    shownRunId.value = runId;
    isShownAgain.value = false;
    if (runId !== null) showings.value += 1;
  }

  /**
   * An open tab comes back with the run it had on its flow; the runs are read for it. One HA has
   * dropped meanwhile leaves the plain flow.
   */
  function showAgain({ entityId, runId }: { entityId: string; runId: string }): Promise<void> {
    const loading = load(entityId);
    shownRunId.value = runId;
    isShownAgain.value = true;
    return loading;
  }

  // #region Fit: whether a run goes onto the blocks shown now (0.17.3)
  /** The flow shown has unsaved edits of its blocks, or of the values of its blueprint. */
  const isEdited = computed(() => {
    const flow = editorStore.flow;
    const edited = editorStore.editedFlow;
    if (!flow || !edited) return false;
    return flow.entityId in drafts.blueprintValues || !isSameBlocks(edited.config, flow.config);
  });
  /**
   * The values of a blueprint were just saved: the page shows them at once, HA's filled-in flow
   * (`editorStore.flow`) and the runs only once HA reloaded it. Until a flow other than this one
   * arrives, no run fits (Session 214, finding A).
   */
  const awaited = shallowRef<Pick<Flow, "entityId" | "config"> | null>(null);
  /** The runs were compared with the blocks of the flow shown, not with an older or newer one. */
  const isCompared = computed(() => {
    const history = current.value;
    const flow = editorStore.flow;
    if (!history?.todaysConfig || !flow || history.entityId !== flow.entityId) return false;
    if (awaited.value?.entityId === flow.entityId) return false;
    return isSameBlocks(history.todaysConfig, flow.config);
  });

  /** "Werte speichern" or "Wert eintragen …" saved new values of the open entry. */
  function noteValuesSaved(entityId: string): void {
    // HA answers the old flow until it has reloaded it: not to be shown again as what was known
    useDetailCacheStore().forget([{ entityId }], [DETAIL_KIND.flow, DETAIL_KIND.runs]);
    const flow = editorStore.flow;
    if (flow?.entityId === entityId) awaited.value = { entityId, config: flow.config };
  }

  /** Whether `run` may mark the blocks shown now, and if not, why (`runFitOf`). */
  function fitOf(run: Run): RunFit {
    return runFitOf({
      run,
      isEdited: isEdited.value,
      isCompared: isCompared.value,
      isLoading: isLoading.value || editorStore.isFlowLoading,
    });
  }

  // A save or a change in HA shows another flow than the runs were compared with (the flow comes
  // first, the runs follow the entries): they are read again at once. Only on a new flow, so an
  // answer that still does not fit (HA reloading) asks nothing more; the next live message does.
  watch(
    () => editorStore.flow?.config,
    () => {
      // Waits for HA's new filled-in flow: compared whole (values may stand in `variables`), so
      // HA's old one answered again during its reload keeps waiting, and no run is read for it
      const flow = editorStore.flow;
      const wait = awaited.value;
      if (wait && (flow?.entityId !== wait.entityId || !isSameConfig(flow.config, wait.config)))
        awaited.value = null;
      const isOpen = current.value !== null && current.value.entityId === flow?.entityId;
      if (isOpen && !awaited.value && !isCompared.value) void refresh();
    },
  );
  // #endregion Fit

  return {
    current,
    isLoading,
    hasError,
    shownRunId,
    showings,
    isShownAgain,
    load,
    refresh,
    refreshRuns,
    refreshOf,
    leave,
    loadIfOwed,
    keepMore,
    showOnFlow,
    showAgain,
    fitOf,
    noteValuesSaved,
  };
});
