import { flushPromises } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope, nextTick, ref, type EffectScope } from "vue";

import { fetchEntities } from "@/services/editorService";
import { reportOtherEntry } from "@/services/otherEntryWatch";
import { useAiStore } from "@/stores/aiStore";
import { useAdminStore } from "@/stores/adminStore";
import { useAuthStore } from "@/stores/authStore";
import { useBlueprintFillStore, type FillSession } from "@/stores/blueprintFillStore";
import { useDetailCacheStore } from "@/stores/detailCacheStore";
import { useFoldersStore } from "@/stores/foldersStore";
import { SCOPE_ENTITIES } from "@/constants/entries";
import { useEditorStore } from "@/stores/editorStore";
import { useEntityDetailStore } from "@/stores/entityDetailStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useStudioStore } from "@/stores/studioStore";
import { useTracesStore } from "@/stores/tracesStore";

import { STATES_RELOAD_MS, useLiveUpdates } from "../useLiveUpdates";

// The live stream, fed by the test; the tab stays visible
const stream = ref<string | null>(null);
const status = ref("OPEN");
const visibility = ref("visible");
vi.mock("@vueuse/core", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@vueuse/core")>();

  return {
    ...actual,
    useEventSource: () => ({ data: stream, status }),
    useDocumentVisibility: () => visibility,
  };
});

// The entity list as HA has it: read for real where a test counts the reads
vi.mock("@/services/editorService", async (original) => {
  const actual = await original<typeof import("@/services/editorService")>();

  return { ...actual, fetchEntities: vi.fn<typeof actual.fetchEntities>() };
});

// In HomeAce's own container the same test stream comes through useLiveStream
const canConnect = { value: null as boolean | null };
vi.mock("../useLiveStream", () => ({
  useLiveStream: (options: { canConnect: { value: boolean } }) => {
    canConnect.value = options.canConnect.value;
    return { data: stream, status: ref("OPEN") };
  },
}));

describe("useLiveUpdates", () => {
  let scope: EffectScope;

  afterEach(() => scope.stop());

  beforeEach(() => {
    setActivePinia(createPinia());
    stream.value = null;
    status.value = "OPEN";
    visibility.value = "visible";
  });

  function setup() {
    const entries = useEntriesStore();
    const editor = useEditorStore();
    const refresh = vi.spyOn(entries, "refresh").mockResolvedValue();
    const refreshFlow = vi.spyOn(editor, "refreshFlow").mockResolvedValue();
    vi.spyOn(useAiStore(), "loadPlans").mockResolvedValue();
    scope = effectScope();
    const live = scope.run(() => useLiveUpdates())!;
    return { live, refresh, refreshFlow };
  }

  it("reloads quietly after a change", async () => {
    const { live, refresh, refreshFlow } = setup();

    stream.value = JSON.stringify({ type: "changed", seq: 1 });
    await nextTick();

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(refreshFlow).toHaveBeenCalledTimes(1);
    expect(live.hasSkippedMessage.value).toBe(false);
  });

  it("asks the backend itself when the stream ends inside HA: the browser does not say why", async () => {
    const askAgain = vi.spyOn(useAdminStore(), "askAgain").mockReturnValue();
    setup();
    expect(askAgain).not.toHaveBeenCalled();

    status.value = "CLOSED";
    await nextTick();

    expect(askAgain).toHaveBeenCalledTimes(1);
  });

  it("reads the current state once when HA says again who is an administrator", async () => {
    const admin = useAdminStore();
    const { refresh } = setup();
    admin.isWaiting = true;
    await nextTick();
    expect(refresh).not.toHaveBeenCalled();

    admin.isWaiting = false;
    await nextTick();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  describe("what the details remember", () => {
    const A = "automation.a";
    const LAMP = "light.lamp";

    /** Both are remembered as up to date. @returns Whether the flow of one still counts as that. */
    function remember() {
      const cache = useDetailCacheStore();
      for (const id of [A, LAMP]) cache.answered(cache.ask("flow", id), { entityId: id });
      return (id: string): boolean => {
        cache.open("flow", id);
        return cache.waitingFor("flow", id)?.isStale === false;
      };
    }

    it("a change makes old what it names, before anything is asked again", () => {
      const { refreshFlow } = setup();
      const isFresh = remember();
      let atRequest: boolean | null = null;
      refreshFlow.mockImplementation(async () => void (atRequest = isFresh(A)));

      stream.value = JSON.stringify({ type: "changed", ids: [A], seq: 1 });

      expect(atRequest).toBe(false);
      expect(isFresh(LAMP)).toBe(true);
    });

    it("only switched: the flow stays up to date", () => {
      setup();
      const isFresh = remember();

      stream.value = JSON.stringify({ type: "changed", ids: [A], isSwitchOnly: true, seq: 1 });

      expect(isFresh(A)).toBe(true);
    });

    it("the connection is gone: all of it is old, and nothing new counts as up to date (U58)", async () => {
      setup();
      const isFresh = remember();
      status.value = "CLOSED";
      await nextTick();
      expect(isFresh(A)).toBe(false);

      expect(remember()(A)).toBe(false);

      status.value = "OPEN";
      await nextTick();
      expect(isFresh(A)).toBe(false);
      expect(remember()(A)).toBe(true);
    });

    it("the window comes back on view: nobody knows what was missed, all of it is old", async () => {
      setup();
      const isFresh = remember();
      visibility.value = "hidden";
      await nextTick();
      visibility.value = "visible";
      await nextTick();

      expect(isFresh(A)).toBe(false);
      expect(isFresh(LAMP)).toBe(false);
    });

    it.each(["starting", "outdated"] as const)(
      "the list of entries is %s: the same (U59)",
      (listState) => {
        setup();
        const isFresh = remember();
        useEntriesStore().listState = listState;

        expect(isFresh(A)).toBe(false);
        expect(remember()(A)).toBe(false);
      },
    );
  });

  it("reads everything again when the stream is back: what HA sent meanwhile was never heard", async () => {
    status.value = "CONNECTING";
    const { refresh, refreshFlow } = setup();
    status.value = "OPEN";
    await nextTick();
    // The first connection: the page has just read everything
    expect(refresh).not.toHaveBeenCalled();

    status.value = "CONNECTING";
    await nextTick();
    expect(refresh).not.toHaveBeenCalled();
    status.value = "OPEN";
    await nextTick();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(refreshFlow).toHaveBeenCalledTimes(1);
  });

  it("an answer says an entity ID is another entry's by now: reads the lists again, once for several", async () => {
    const { refresh, refreshFlow } = setup();
    const loadEntities = vi.spyOn(useLookupsStore(), "loadEntities").mockResolvedValue();

    reportOtherEntry();
    reportOtherEntry();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(loadEntities).toHaveBeenCalledExactlyOnceWith(true);
    // The open flow follows its entry with the list; under the old ID it would be the other one's
    expect(refreshFlow).not.toHaveBeenCalled();

    await flushPromises();
    reportOtherEntry();
    expect(refresh).toHaveBeenCalledTimes(2);

    scope.stop();
    reportOtherEntry();
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("reads every message when several arrive at once (one network packet)", async () => {
    const { live, refresh } = setup();

    stream.value = JSON.stringify({ type: "changed", ids: ["light.a"], seq: 1 });
    stream.value = JSON.stringify({ type: "skipped", seq: 2 });
    stream.value = JSON.stringify({ type: "groups", seq: 3 });
    await nextTick();

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(live.hasSkippedMessage.value).toBe(true);
  });

  it("marks a skipped event and reloads nothing for it, also not after later changes", async () => {
    const { live, refresh, refreshFlow } = setup();

    stream.value = JSON.stringify({ type: "skipped", seq: 1 });
    await nextTick();

    expect(live.hasSkippedMessage.value).toBe(true);
    expect(refresh).not.toHaveBeenCalled();
    expect(refreshFlow).not.toHaveBeenCalled();

    // A later change reloads as always, but no quiet reload reads all a skipped event can touch
    stream.value = JSON.stringify({ type: "changed", seq: 2 });
    await nextTick();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(live.hasSkippedMessage.value).toBe(true);
  });

  it("reloads only the runs of the open entry when one of its runs started or ended", async () => {
    const { refresh, refreshFlow } = setup();
    const refreshRuns = vi.spyOn(useTracesStore(), "refreshRuns").mockResolvedValue();
    useStudioStore().selectedEntityId = "automation.licht";

    stream.value = JSON.stringify({ type: "run", entityId: "automation.flur", seq: 1 });
    await nextTick();
    expect(refreshRuns).not.toHaveBeenCalled();

    stream.value = JSON.stringify({ type: "run", entityId: "automation.licht", seq: 2 });
    await nextTick();
    expect(refreshRuns).toHaveBeenCalledWith("automation.licht");
    // No reload of the whole app for a run
    expect(refresh).not.toHaveBeenCalled();
    expect(refreshFlow).not.toHaveBeenCalled();
  });

  it("reads the entity list again when a group may count as something else, only for open blueprint values", async () => {
    const { refresh, refreshFlow } = setup();
    const loadEntities = vi.spyOn(useLookupsStore(), "loadEntities").mockResolvedValue();
    const fillStore = useBlueprintFillStore();

    // A finished entry with tiles is open (a form being filled in is a session too)
    const session = { recipe: { ingredients: [] }, values: {}, marked: null, isEntry: true };
    fillStore.setEntrySession(session as unknown as FillSession);
    await nextTick();
    expect(loadEntities).not.toHaveBeenCalled();

    stream.value = JSON.stringify({ type: "groups", seq: 1 });
    await nextTick();
    expect(loadEntities).toHaveBeenCalledTimes(1);
    expect(loadEntities).toHaveBeenCalledWith(true);
    // Its own narrow signal: the lists and the open flow do not reload for it
    expect(refresh).not.toHaveBeenCalled();
    expect(refreshFlow).not.toHaveBeenCalled();

    // And an ordinary change still reads no entities while they are not shown
    stream.value = JSON.stringify({ type: "changed", seq: 2 });
    await nextTick();
    expect(loadEntities).toHaveBeenCalledTimes(1);
  });

  it("makes up for a group signal once when blueprint values are opened after it", async () => {
    setup();
    vi.mocked(fetchEntities).mockReset();
    vi.mocked(fetchEntities).mockResolvedValue([]);
    const lookups = useLookupsStore();
    const fillStore = useBlueprintFillStore();
    const session = { recipe: { ingredients: [] }, values: {}, marked: null, isEntry: true };
    const open = () => fillStore.setEntrySession(session as unknown as FillSession);

    // Nothing of a blueprint is open: nobody needs the members' classes now
    stream.value = JSON.stringify({ type: "groups", seq: 1 });
    await nextTick();
    stream.value = JSON.stringify({ type: "groups", seq: 2 });
    await nextTick();
    expect(fetchEntities).not.toHaveBeenCalled();

    // The group was changed in HA while its settings were open; now a blueprint's entry is opened
    open();
    await nextTick();
    expect(fetchEntities).toHaveBeenCalledTimes(1);
    await lookups.loadEntities();

    // Opened again without a new signal: nothing to make up for
    fillStore.setEntrySession(null);
    await nextTick();
    open();
    await nextTick();
    expect(fetchEntities).toHaveBeenCalledTimes(1);
  });

  it("reads nothing again for values a form opened: it made up for the signal before", async () => {
    setup();
    vi.mocked(fetchEntities).mockReset();
    vi.mocked(fetchEntities).mockResolvedValue([]);
    const lookups = useLookupsStore();
    const fillStore = useBlueprintFillStore();

    stream.value = JSON.stringify({ type: "groups", seq: 1 });
    await nextTick();
    // What `start` does before it suggests anything, then the form is there
    await lookups.catchUpGroups();
    fillStore.fill = { recipe: { ingredients: [] }, values: {}, marked: null } as never;
    await nextTick();

    expect(fillStore.session).not.toBeNull();
    expect(fetchEntities).toHaveBeenCalledTimes(1);
  });

  describe("values of entities (0.17-Fund 12)", () => {
    afterEach(() => vi.useRealTimers());

    const batch = (seq: number, isTrimmed = false) =>
      JSON.stringify({
        type: "states",
        states: [{ entityId: "sensor.temp", state: "22", unit: "°C", deviceClass: null }],
        isTrimmed,
        seq,
      });

    it("applies values only while the entity list or an entity's details are open", async () => {
      const { refresh } = setup();
      const lookups = useLookupsStore();
      const applyStates = vi.spyOn(lookups, "applyStates");
      const loadEntities = vi.spyOn(lookups, "loadEntities").mockResolvedValue();

      stream.value = batch(1);
      await nextTick();
      expect(applyStates).not.toHaveBeenCalled();

      useStudioStore().toggleListScope(SCOPE_ENTITIES);
      stream.value = batch(2);
      await nextTick();
      expect(applyStates).toHaveBeenCalledTimes(1);
      // In place: no full read, no reload of the entries
      expect(loadEntities).not.toHaveBeenCalled();
      expect(refresh).not.toHaveBeenCalled();
    });

    it("hands them to the entries whatever is shown: a group in the list follows its lamps", async () => {
      const { refresh } = setup();
      const applyStates = vi.spyOn(useEntriesStore(), "applyStates");

      stream.value = batch(1);
      await nextTick();

      expect(applyStates).toHaveBeenCalledExactlyOnceWith([
        expect.objectContaining({ entityId: "sensor.temp", state: "22" }),
      ]);
      expect(refresh).not.toHaveBeenCalled();
    });

    it("lets the open details read their entity again when its value changed", async () => {
      setup();
      const detail = useEntityDetailStore();
      detail.current = { entityId: "sensor.temp" } as never;
      const refreshDetail = vi.spyOn(detail, "refresh").mockResolvedValue();

      stream.value = batch(1);
      await nextTick();

      expect(refreshDetail).toHaveBeenCalledTimes(1);
    });

    it("reads the whole list again for a trimmed batch, at most every 30 s", async () => {
      vi.useFakeTimers();
      setup();
      const lookups = useLookupsStore();
      const loadEntities = vi.spyOn(lookups, "loadEntities").mockResolvedValue();
      useStudioStore().toggleListScope(SCOPE_ENTITIES);

      stream.value = batch(1, true);
      await nextTick();
      stream.value = batch(2, true);
      await nextTick();
      expect(loadEntities).toHaveBeenCalledTimes(1);

      vi.advanceTimersByTime(STATES_RELOAD_MS);
      stream.value = batch(3, true);
      await nextTick();
      expect(loadEntities).toHaveBeenCalledTimes(2);
    });
  });
});

describe("useLiveUpdates in HomeAce's own container", () => {
  let scope: EffectScope;

  afterEach(() => scope.stop());

  beforeEach(() => {
    setActivePinia(createPinia());
    stream.value = null;
    canConnect.value = null;
  });

  it("reads the stream with the session header, and not while logged out", () => {
    const auth = useAuthStore();
    auth.mode = "session";
    auth.sessionState = "loggedOut";
    scope = effectScope();
    const live = scope.run(() => useLiveUpdates())!;

    expect(canConnect.value).toBe(false);
    expect(live.isLive.value).toBe(true);
  });

  it("keeps the stream closed while another user is logged in", () => {
    const auth = useAuthStore();
    auth.mode = "session";
    auth.sessionState = "otherUser";
    scope = effectScope();
    scope.run(() => useLiveUpdates());

    expect(canConnect.value).toBe(false);
  });

  it("reads the current state once after a new login or when HA confirms it again", async () => {
    const auth = useAuthStore();
    auth.mode = "session";
    const refresh = vi.spyOn(useEntriesStore(), "refresh").mockResolvedValue();
    const folders = vi.spyOn(useFoldersStore(), "load").mockResolvedValue();
    vi.spyOn(useAiStore(), "loadPlans").mockResolvedValue();
    scope = effectScope();
    scope.run(() => useLiveUpdates());

    auth.sessionState = "loggedOut";
    await nextTick();
    expect(refresh).not.toHaveBeenCalled();

    auth.sessionState = "ok";
    await nextTick();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(folders).toHaveBeenCalledTimes(1);

    auth.sessionState = "waiting";
    await nextTick();
    auth.sessionState = "ok";
    await nextTick();
    expect(refresh).toHaveBeenCalledTimes(2);

    // Another tab logged in anew before this one noticed the end
    auth.renewals += 1;
    await nextTick();
    expect(refresh).toHaveBeenCalledTimes(3);
  });
});
