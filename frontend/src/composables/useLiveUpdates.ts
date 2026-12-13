import { useDocumentVisibility, useEventSource } from "@vueuse/core";
import { computed, readonly, ref, watch, type ComputedRef, type Ref } from "vue";

import { useAiStore } from "@/stores/aiStore";
import { useEditorStore } from "@/stores/editorStore";
import { useEntityDetailStore } from "@/stores/entityDetailStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useFoldersStore } from "@/stores/foldersStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useStudioStore } from "@/stores/studioStore";
import { useTracesStore } from "@/stores/tracesStore";

/** Relative, like every API call, so it also works behind HA ingress. */
const EVENTS_URL = "api/events";
const VISIBLE = "visible";

/** The types of the default message (backend `live.controller.ts`). */
export const LIVE_MESSAGE = {
  changed: "changed",
  skipped: "skipped",
  /** A run of one automation or script started or ended (`entityId`). */
  run: "run",
} as const;

type LiveMessage = { type: string; entityId: string | null };

/**
 * A message (`{"type":"changed","seq":3}`, `{"type":"run","entityId":"automation.x","seq":4}`);
 * unreadable counts as a change.
 */
function readMessage(message: string | null): LiveMessage {
  try {
    const parsed = JSON.parse(message ?? "") as { type?: unknown; entityId?: unknown } | null;
    return {
      type: typeof parsed?.type === "string" ? parsed.type : LIVE_MESSAGE.changed,
      entityId: typeof parsed?.entityId === "string" ? parsed.entityId : null,
    };
  } catch {
    return { type: LIVE_MESSAGE.changed, entityId: null };
  }
}

/**
 * Keeps the studio in step with HA: the backend sends a message after relevant changes
 * (GET /api/events), and the entries reload quietly. The browser reconnects the stream on its own;
 * when the tab becomes visible again, it reloads once in case events were missed meanwhile.
 *
 * @returns Whether the live connection is open, for a status hint in the UI, and whether an event
 *   of HA was skipped as too large: then a change may be missing until the page is reloaded.
 */
export function useLiveUpdates(): {
  isLive: ComputedRef<boolean>;
  hasSkippedMessage: Readonly<Ref<boolean>>;
} {
  const entriesStore = useEntriesStore();
  const foldersStore = useFoldersStore();
  const editorStore = useEditorStore();
  const ai = useAiStore();
  const lookups = useLookupsStore();
  const studio = useStudioStore();
  const entityDetail = useEntityDetailStore();
  const traces = useTracesStore();
  const { data, status } = useEventSource(EVENTS_URL, [], { autoReconnect: true });
  const visibility = useDocumentVisibility();
  /**
   * Stays until the page reloads: the quiet reloads below never read everything an event can
   * change (areas, labels, every state), so none of them may say the gap is closed. Nothing
   * reloads for it either: an integration that keeps sending too much would reload in a loop.
   */
  const hasSkippedMessage = ref(false);

  // A default message means "something changed", "skipped" (an event too large to read) or "run"
  // (one run started or ended); the heartbeat comes as its own event type and does not touch `data`.
  watch(data, (message) => {
    const { type, entityId } = readMessage(message);
    if (type === LIVE_MESSAGE.skipped) {
      hasSkippedMessage.value = true;
      return;
    }
    // A run reloads only the runs of the open entry, nothing else: automations that run every
    // second must not reload the whole app all the time.
    if (type === LIVE_MESSAGE.run) {
      if (entityId && entityId === studio.selectedEntityId) void traces.refreshRuns(entityId);
      return;
    }
    void entriesStore.refresh();
    void editorStore.refreshFlow();
    // Plain entities only while they are shown; reading every state is not free in a big HA.
    if (studio.isShowingEntities) void lookups.loadEntities(true);
    // An open entity's details follow HA (its form keeps what the user is typing)
    if (entityDetail.current) void entityDetail.refresh();
    // New folder plans from an AI arrive the same way.
    void ai.loadPlans();
  });

  watch(visibility, (current) => {
    if (current !== VISIBLE) return;

    void entriesStore.refresh();
    void foldersStore.load();
    void ai.loadPlans();
  });

  return {
    isLive: computed(() => status.value === "OPEN"),
    hasSkippedMessage: readonly(hasSkippedMessage),
  };
}
