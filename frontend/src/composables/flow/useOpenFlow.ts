import { ref, shallowRef } from "vue";

import { DETAIL_KIND } from "@/constants/detailCache";
import { isDisabledElsewhere, isGone } from "@/services/api";
import { fetchFlow } from "@/services/editorService";
import { createRemembered } from "@/stores/remembered";
import type { Flow } from "@/types/editor";

import { useFlowAnswers } from "./useFlowAnswers";

/**
 * The flow of the open automation or script as HA has it (part of `editorStore`): opening it,
 * reading it again quietly, and why it is not there. One that was open before stands there at once
 * (docs/features/detail-cache.md).
 */
export function useOpenFlow() {
  const flow = ref<Flow | null>(null);
  const isFlowLoading = ref(false);
  const hasFlowError = ref(false);
  /** Why the flow did not load, for a reason the tab names (HA's answer too large); else null. */
  const flowError = shallowRef<unknown>(null);
  /** The flow to open is gone from HA; no error, the flow tab says so kindly. */
  const isFlowGone = ref(false);
  /** Disabled in HA and in no file HomeAce can read (a package): not gone, the tab says what is. */
  const isFlowDisabledElsewhere = ref(false);
  /** The flow the user opened last (null after `clearFlow`); a load for another one shows nothing. */
  let wantedId: string | null = null;
  /** The number of the last quiet reload that failed; 0 once a later one was answered. */
  let failedRefresh = 0;

  const answers = useFlowAnswers({
    onSaveForgotten: (entityId) => {
      if (flow.value?.entityId === entityId) void refreshFlow();
    },
  });
  const remembered = createRemembered<Flow>({
    kind: DETAIL_KIND.flow,
    load: (entityId) => loadFlow(entityId, { isQuiet: true }),
  });

  /**
   * Opens a flow. Only the flow opened last counts: an answer for one the user has left changes
   * nothing. An answer asked before a save of this flow is old; if nothing newer of this flow is
   * shown yet (the user saved it, went to another entry and came back meanwhile), it asks again.
   * The flow the user left goes at once: until the next one is here, its unsaved edits belong to
   * nothing on the page, and "Verwerfen" or saving there would act on the wrong entry.
   *
   * `isQuiet`: another try after a failure; the tab keeps saying so until the flow is here.
   */
  async function loadFlow(entityId: string, { isQuiet = false } = {}): Promise<void> {
    wantedId = entityId;
    if (flow.value?.entityId !== entityId) flow.value = remembered.open(entityId);
    if (!isQuiet) {
      isFlowLoading.value = !remembered.isWaiting();
      noteFlowError(null);
    }

    try {
      // Twice at most: a second save of this flow during the second load is not a real case
      for (let tries = 0; tries < 2; tries++) {
        const asked = answers.ask();
        const request = remembered.ask(entityId);
        const loaded = await fetchFlow(entityId);
        // Another entry was opened while this one was loading; its own load shows it
        if (wantedId !== entityId) return;
        const shown = answers.newest({ asked, loaded });
        if (shown) {
          flow.value = remembered.keep(request, shown);
          noteFlowError(null);
          return;
        }
        // A newer answer or the save itself already shows this flow
        if (flow.value?.entityId === entityId) return remembered.reconciled(entityId);
      }
    } catch (error) {
      if (wantedId !== entityId) return;
      // HA is away: what was here before stays, and the page says since when
      if (remembered.fail(entityId, error) === "kept") return noteFlowError(null);
      flow.value = null;
      noteFlowError(error);
      if (hasFlowError.value) console.error("Loading the flow failed", error);
    } finally {
      if (wantedId === entityId) isFlowLoading.value = false;
    }
  }

  /**
   * Reloads the open flow quietly, e.g. after a live change in HA. Unsaved edits stay; if HA's
   * version changed, `hasRemoteChange` tells the user. A flow that is gone says nothing here: the
   * list shows that it went, and HA may only be reloading its automations. An answer older than
   * the last save or HA's old config right after it changes nothing (see `newest`).
   */
  async function refreshFlow(): Promise<void> {
    const entityId = flow.value?.entityId;

    if (!entityId) return;

    const asked = answers.ask();
    const request = remembered.ask(entityId);
    try {
      const loaded = await fetchFlow(entityId);
      const shown = flow.value?.entityId === entityId ? answers.newest({ asked, loaded }) : null;
      if (shown) flow.value = remembered.keep(request, shown);
      if (asked > failedRefresh) failedRefresh = 0;
    } catch (error) {
      failedRefresh = asked;
      if (isGone(error)) remembered.forget({ entityId });
      else console.error("Refreshing the flow failed", error);
    }
  }

  /** Asks again after a failed quiet reload. */
  function refreshFlowIfOwed(): void {
    if (failedRefresh > 0) void refreshFlow();
  }

  function clearFlow(): void {
    wantedId = null;
    flow.value = remembered.open(null);
    isFlowLoading.value = false;
    noteFlowError(null);
  }

  /** HA saved it and has it like this now, also when another flow is open meanwhile. */
  function showSaved(saved: Flow): void {
    remembered.put(saved.entityId, saved);
    if (flow.value?.entityId === saved.entityId) flow.value = saved;
  }

  /** Why the flow is not there, as the tab says it; null: nothing is wrong. */
  function noteFlowError(error: unknown): void {
    isFlowDisabledElsewhere.value = isDisabledElsewhere(error);
    isFlowGone.value = isGone(error) && !isFlowDisabledElsewhere.value;
    hasFlowError.value = error !== null && !isFlowGone.value && !isFlowDisabledElsewhere.value;
    flowError.value = hasFlowError.value ? error : null;
  }

  return {
    flow,
    /** It is what HA had when it was open last; HA has not answered yet. */
    isFromBefore: remembered.isWaiting,
    isFlowLoading,
    hasFlowError,
    flowError,
    isFlowGone,
    isFlowDisabledElsewhere,
    answers,
    loadFlow,
    refreshFlow,
    refreshFlowIfOwed,
    clearFlow,
    showSaved,
    /** HA refused a save: what is known of it is not what HA has. */
    forgetFlow: (entityId: string): void => remembered.forget({ entityId }),
  };
}
