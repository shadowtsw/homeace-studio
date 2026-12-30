import { useDocumentVisibility, useEventSource } from "@vueuse/core";
import { computed, onScopeDispose, readonly, ref, watch, type ComputedRef, type Ref } from "vue";

import { watchOtherEntry } from "@/services/otherEntryWatch";
import { useAiStore } from "@/stores/aiStore";
import { useAdminStore } from "@/stores/adminStore";
import { useAuthStore } from "@/stores/authStore";
import { useBlueprintFillStore } from "@/stores/blueprintFillStore";
import { useDetailCacheStore } from "@/stores/detailCacheStore";
import { useEditorStore } from "@/stores/editorStore";
import { useEntityDetailStore } from "@/stores/entityDetailStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useEventValuesStore } from "@/stores/eventValuesStore";
import { useFoldersStore } from "@/stores/foldersStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useStudioStore } from "@/stores/studioStore";
import { useTracesStore } from "@/stores/tracesStore";
import { LIST_STATE } from "@/utils/live/haList";
import { LIVE_MESSAGE, readLiveMessage, staleAfter } from "@/utils/live/liveMessage";
import type { LiveStates } from "@/utils/live/liveStates";

import { useLiveStream } from "./useLiveStream";

/** Relative, like every API call, so it also works behind HA ingress. */
const EVENTS_URL = "api/events";
const VISIBLE = "visible";
/**
 * More values changed than one batch carries: the open entity list reads all again, but at most
 * this often (energy sensors of a big home can stay above the limit for good).
 */
export const STATES_RELOAD_MS = 30_000;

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
  const eventValues = useEventValuesStore();
  const detailCache = useDetailCacheStore();
  const auth = useAuthStore();
  const admin = useAdminStore();
  // In HomeAce's own container the stream must carry the session key, which EventSource cannot
  const { data, status } = auth.isContainer
    ? useLiveStream({
        url: EVENTS_URL,
        // Not logged out, and never while another user is logged in
        canConnect: computed(
          () => auth.sessionState !== "loggedOut" && auth.sessionState !== "otherUser",
        ),
      })
    : useEventSource(EVENTS_URL, [], { autoReconnect: true });
  const fillStore = useBlueprintFillStore();
  const visibility = useDocumentVisibility();
  /**
   * Stays until the page reloads: the quiet reloads below never read everything an event can
   * change (areas, labels, every state), so none of them may say the gap is closed. Nothing
   * reloads for it either: an integration that keeps sending too much would reload in a loop.
   */
  const hasSkippedMessage = ref(false);

  // A default message means "something changed", "skipped" (an event too large to read), "run"
  // (one run started or ended), "states" (new values) or "groups" (a group may count as something
  // else); the heartbeat comes as its own event type and does not touch `data`.
  /** When the entity list was last read again because a batch was trimmed; null before. */
  let lastStatesReload: number | null = null;

  /**
   * New values (0.17-Fund 12), written in place (no full read per change): always into the helpers of
   * the list HA does not manage itself (Fund 138), into the entities only while their list or an
   * entity's details are open; the open details read their entity again. A trimmed batch
   * still brings the values changed last; the list reads all at most every 30 s for the rest.
   */
  function applyStates({ states, isTrimmed }: LiveStates): void {
    // Events are kept whatever is shown: a menu may wait for a press (Fund 18)
    eventValues.learn(states);
    entriesStore.applyStates(states);
    const openEntity = entityDetail.current?.entityId ?? null;
    if (!studio.isShowingEntities && openEntity === null) return;
    lookups.applyStates(states);
    if (openEntity && states.some((state) => state.entityId === openEntity)) {
      void entityDetail.refresh();
    }
    if (!isTrimmed || !studio.isShowingEntities) return;
    const now = Date.now();
    if (lastStatesReload !== null && now - lastStatesReload < STATES_RELOAD_MS) return;
    lastStatesReload = now;
    void lookups.loadEntities(true);
  }

  function take(message: string | null): void {
    const read = readLiveMessage(message);
    const { type, entityId, values, switched } = read;
    // First: what is asked for below is newer than the change
    for (const scope of staleAfter(read)) detailCache.markStale(scope);
    if (type === LIVE_MESSAGE.states) {
      if (values) applyStates(values);
      return;
    }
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
    // What a group counts as in a blueprint comes with the entity list (`memberClasses`): open
    // blueprint values (a form, or a finished entry's tiles) read it again, nobody else does.
    if (type === LIVE_MESSAGE.groups) {
      if (fillStore.session) void lookups.loadEntities(true);
      else lookups.missGroups();
      return;
    }
    // Only switched: what is made from settings and names stays; what follows from the switch comes
    // with the entries (`useStudioLoading`)
    void entriesStore.refresh(switched ? { switched } : {});
    // Plain entities only while they are shown; reading every state is not free in a big HA.
    if (studio.isShowingEntities) void lookups.loadEntities(true);
    // An open entity's details follow HA (its form keeps what the user is typing)
    if (entityDetail.current) void entityDetail.refresh();
    if (switched) return;
    void editorStore.refreshFlow();
    // New folder plans from an AI arrive the same way.
    void ai.loadPlans();
  }
  // Sync: `useLiveStream` hands over all messages of a network packet at once, and a change often
  // comes with "groups"; a batched watcher would only see the last one
  watch(data, take, { flush: "sync" });

  // Blueprint values opened after such a signal make up for it, once. A form did so before it
  // opened, for its suggestions (`blueprintFillStore.start`); this is for a finished entry
  watch(
    () => fillStore.session !== null,
    (isOpen) => {
      if (isOpen) void lookups.catchUpGroups();
    },
  );

  /** Events may have been missed meanwhile; one quiet reload shows the current state. */
  function catchUp(): void {
    detailCache.markStale();
    void entriesStore.refresh();
    void editorStore.refreshFlow();
    void foldersStore.load();
    void ai.loadPlans();
  }

  // An answer said that an entity ID is another entry's by now: this page missed it. Several at once
  // (a run over ticked rows) read the lists once
  let isReadingLists = false;
  watchOtherEntry(() => {
    if (isReadingLists) return;
    isReadingLists = true;
    detailCache.markStale();
    void Promise.all([entriesStore.refresh(), lookups.loadEntities(true)]).finally(
      () => (isReadingLists = false),
    );
  });
  onScopeDispose(() => watchOtherEntry(null));

  watch(visibility, (current) => {
    if (current === VISIBLE) catchUp();
  });

  // In the container: after "Abgemeldet" or "Wartet auf Home Assistant" requests were refused, so
  // the list may say "Keine Verbindung" and changes are missing until it reads again. The same after
  // a new login of another tab, also when this one never noticed that the old login had ended
  watch([() => auth.sessionState, () => auth.renewals], ([current, renewals], [last, before]) => {
    if (current === "ok" && (last !== "ok" || renewals !== before)) catchUp();
  });

  // The connection was cut off and is back: what HA sent meanwhile was never heard, and the page may
  // stay visible all the time. Counts as "anything may have changed"
  const isLive = computed(() => status.value === "OPEN");
  // Nor is anything the details remember up to date while nobody hears HA, or HA has no whole list
  const isHeard = computed(
    () =>
      isLive.value &&
      entriesStore.listState !== LIST_STATE.starting &&
      entriesStore.listState !== LIST_STATE.outdated,
  );
  watch(isHeard, (heard) => detailCache.setHeard(heard), { immediate: true, flush: "sync" });
  let wasLive = isLive.value;
  watch(isLive, (isOpen) => {
    if (isOpen && wasLive) take(null);
    wasLive ||= isOpen;
  });
  // Inside HA the browser does not tell why the stream is refused (no administrator any more, HA does
  // not answer): the page asks itself
  watch(status, (current) => {
    if (current === "CLOSED" && !auth.isContainer) admin.askAgain();
  });
  watch(
    () => admin.isWaiting,
    (isWaiting) => {
      if (!isWaiting) catchUp();
    },
  );

  return {
    isLive,
    hasSkippedMessage: readonly(hasSkippedMessage),
  };
}
