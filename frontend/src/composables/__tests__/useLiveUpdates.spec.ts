import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope, nextTick, ref, type EffectScope } from "vue";

import { useAiStore } from "@/stores/aiStore";
import { useEditorStore } from "@/stores/editorStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useStudioStore } from "@/stores/studioStore";
import { useTracesStore } from "@/stores/tracesStore";

import { useLiveUpdates } from "../useLiveUpdates";

// The live stream, fed by the test; the tab stays visible
const stream = ref<string | null>(null);
vi.mock("@vueuse/core", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@vueuse/core")>()),
  useEventSource: () => ({ data: stream, status: ref("OPEN") }),
  useDocumentVisibility: () => ref("visible"),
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
});
