import { useDocumentVisibility, useEventSource } from "@vueuse/core";
import { computed, readonly, ref, watch, type ComputedRef, type Ref } from "vue";

import { useAiStore } from "@/stores/aiStore";
import { useEditorStore } from "@/stores/editorStore";
import { useEntityDetailStore } from "@/stores/entityDetailStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useFoldersStore } from "@/stores/foldersStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useStudioStore } from "@/stores/studioStore";

/** Relative, like every API call, so it also works behind HA ingress. */
const EVENTS_URL = "api/events";
const VISIBLE = "visible";

/** The types of the default message (backend `live.controller.ts`). */
export const LIVE_MESSAGE = {
  changed: "changed",
  skipped: "skipped",
} as const;

/** The type of a message (`{"type":"changed","seq":3}`); unreadable counts as a change. */
function typeOf(message: string | null): string {
  try {
    const parsed = JSON.parse(message ?? "") as { type?: unknown } | null;
    return typeof parsed?.type === "string" ? parsed.type : LIVE_MESSAGE.changed;
  } catch {
    return LIVE_MESSAGE.changed;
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
  const { data, status } = useEventSource(EVENTS_URL, [], { autoReconnect: true });
  const visibility = useDocumentVisibility();
  /**
   * Stays until the page reloads: the quiet reloads below never read everything an event can
   * change (areas, labels, every state), so none of them may say the gap is closed. Nothing
   * reloads for it either: an integration that keeps sending too much would reload in a loop.
   */
  const hasSkippedMessage = ref(false);

  // A default message means "something changed", or "skipped" (an event too large to read);
  // the heartbeat comes as its own event type and does not touch `data`.
  watch(data, (message) => {
    if (typeOf(message) === LIVE_MESSAGE.skipped) {
      hasSkippedMessage.value = true;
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
