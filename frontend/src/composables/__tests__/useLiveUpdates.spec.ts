import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope, nextTick, ref, type EffectScope } from "vue";

import { useAiStore } from "@/stores/aiStore";
import { useAuthStore } from "@/stores/authStore";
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
vi.mock("@vueuse/core", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@vueuse/core")>()),
  useEventSource: () => ({ data: stream, status: ref("OPEN") }),
  useDocumentVisibility: () => ref("visible"),
}));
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
  });
});
