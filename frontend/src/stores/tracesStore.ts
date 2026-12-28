import { defineStore } from "pinia";
import { computed, ref, shallowRef, watch } from "vue";

import { isGone } from "@/services/api";
import { fetchRunHistory, keepRuns, type Run, type RunHistory } from "@/services/tracesService";
import type { Flow } from "@/types/editor";
import { isSameConfig } from "@/utils/drafts";
import { isSameBlocks, runFitOf, type RunFit } from "@/utils/runs/runFit";

import { useDraftsStore } from "./draftsStore";
import { useEditorStore } from "./editorStore";

/**
 * Runs of the open automation or script; reloaded when the entry or HA changes. Whether a run may
 * go onto the blocks shown now is `fitOf` (0.17.3).
 */
export const useTracesStore = defineStore("traces", () => {
  const editorStore = useEditorStore();
  const drafts = useDraftsStore();
  const current = ref<RunHistory | null>(null);
  const isLoading = ref(false);
  const hasError = ref(false);
  /** The run the flow shows on its blocks ("Im Ablauf zeigen"); null shows the plain flow. */
  const shownRunId = ref<string | null>(null);
  /** Counts each "Im Ablauf zeigen": the folded blocks a run reached open once per showing. */
  const showings = ref(0);
  /** The shown run was not picked now: its tab came back with it, and no block opens for it again. */
  const isShownAgain = ref(false);
  /** The entry the next answer is for; answers for an older one are dropped. */
  let wanted: string | null = null;
  /** Counts the requests: an older answer never replaces a newer one (a run's start and end). */
  let latestRequest = 0;

  async function load(entityId: string | null): Promise<void> {
    const isOtherEntry = wanted !== entityId;
    wanted = entityId;
    latestRequest += 1;
    const request = latestRequest;
    const isLatest = (): boolean => wanted === entityId && request === latestRequest;

    if (!entityId) {
      current.value = null;
      return;
    }

    if (current.value?.entityId !== entityId) current.value = null;
    // Not while the first answer for this entry is on its way: a run may wait for it (`showAgain`)
    if (isOtherEntry) shownRunId.value = null;
    isLoading.value = true;
    hasError.value = false;

    try {
      const result = await fetchRunHistory(entityId);
      if (isLatest()) current.value = result;
    } catch (error) {
      if (!isGone(error)) console.error("Loading the run history failed", error);
      if (isLatest()) hasError.value = true;
    } finally {
      if (isLatest()) isLoading.value = false;
    }
  }

  /** After a change in HA, quietly (a run that was running may be done now). */
  function refresh(): Promise<void> {
    return wanted ? load(wanted) : Promise.resolve();
  }

  /**
   * A run of this entry started or ended (live message "run"): its runs reload quietly, if they are
   * the ones loaded. A running run becomes done, a new one appears; "Im Ablauf zeigen" follows.
   */
  function refreshRuns(entityId: string): Promise<void> {
    return current.value?.entityId === entityId && wanted === entityId
      ? load(entityId)
      : Promise.resolve();
  }

  /** Asks again after a failed try. */
  function loadIfOwed(): void {
    if (hasError.value) void refresh();
  }

  /** Some entries were switched: a script that ran says so only that way. */
  function refreshOf(entityIds: readonly string[]): void {
    if (wanted && entityIds.includes(wanted)) void load(wanted);
  }

  /** Errors go to the caller. */
  async function keepMore({ entityId, count }: { entityId: string; count: number }): Promise<void> {
    await keepRuns({ entityId, count });
    await load(entityId);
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
    loadIfOwed,
    keepMore,
    showOnFlow,
    showAgain,
    fitOf,
    noteValuesSaved,
  };
});
