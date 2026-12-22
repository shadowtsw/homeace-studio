import { defineStore } from "pinia";
import { ref } from "vue";

import { ApiError } from "@/services/api";
import { fetchRunHistory, keepRuns, type RunHistory } from "@/services/tracesService";

const HTTP_NOT_FOUND = 404;

/** HA does not find the flow: deleted, or for a moment while HA reloads it (`FLOW_GONE`). */
const isGone = (error: unknown): boolean =>
  error instanceof ApiError && error.status === HTTP_NOT_FOUND;

/** Runs of the open automation or script; reloaded when the entry or HA changes. */
export const useTracesStore = defineStore("traces", () => {
  const current = ref<RunHistory | null>(null);
  const isLoading = ref(false);
  const hasError = ref(false);
  /** The run the flow shows on its blocks ("Im Ablauf zeigen"); null shows the plain flow. */
  const shownRunId = ref<string | null>(null);
  /** Counts each "Im Ablauf zeigen": the folded blocks a run reached open once per showing. */
  const showings = ref(0);
  /** The entry the next answer is for; answers for an older one are dropped. */
  let wanted: string | null = null;
  /** Counts the requests: an older answer never replaces a newer one (a run's start and end). */
  let latestRequest = 0;

  async function load(entityId: string | null): Promise<void> {
    wanted = entityId;
    latestRequest += 1;
    const request = latestRequest;
    const isLatest = (): boolean => wanted === entityId && request === latestRequest;

    if (!entityId) {
      current.value = null;
      return;
    }

    if (current.value?.entityId !== entityId) {
      current.value = null;
      shownRunId.value = null;
    }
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

  /** Errors go to the caller. */
  async function keepMore({ entityId, count }: { entityId: string; count: number }): Promise<void> {
    await keepRuns({ entityId, count });
    await load(entityId);
  }

  function showOnFlow(runId: string | null): void {
    shownRunId.value = runId;
    if (runId !== null) showings.value += 1;
  }

  return {
    current,
    isLoading,
    hasError,
    shownRunId,
    showings,
    load,
    refresh,
    refreshRuns,
    keepMore,
    showOnFlow,
  };
});
