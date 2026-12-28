import { flushPromises } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Run, RunHistory } from "@/services/tracesService";

import { useDraftsStore } from "../draftsStore";
import { useEditorStore } from "../editorStore";
import { useTracesStore } from "../tracesStore";

const fetchRunHistory = vi.fn<(entityId: string) => Promise<RunHistory>>();
vi.mock("@/services/tracesService", () => ({
  fetchRunHistory: (entityId: string) => fetchRunHistory(entityId),
  keepRuns: vi.fn<() => Promise<void>>(),
}));

function run(runId: string, result: Run["result"]): Run {
  return {
    runId,
    startedAt: "2026-12-13T21:52:00Z",
    finishedAt: result === "running" ? null : "2026-12-13T21:52:02Z",
    result,
    lastStep: "action/0",
    error: null,
    start: {
      triggerIndex: null,
      entityId: null,
      from: null,
      to: null,
      description: null,
      by: "user",
    },
    configAtRun: "current",
    steps: [],
  };
}

const history = (entityId: string, runs: Run[]): RunHistory => ({
  entityId,
  storedTraces: 5,
  todaysConfig: {},
  runs,
});

/** An answer the test lets arrive when it wants. */
function later(): { promise: Promise<RunHistory>; arrive: (value: RunHistory) => void } {
  let arrive: (value: RunHistory) => void = () => undefined;
  const promise = new Promise<RunHistory>((resolve) => {
    arrive = resolve;
  });
  return { promise, arrive };
}

describe("tracesStore.refreshRuns (live message of a run)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    fetchRunHistory.mockReset();
  });

  it("reloads the runs of the loaded entry: a running run becomes done, the shown run stays", async () => {
    const traces = useTracesStore();
    fetchRunHistory.mockResolvedValueOnce(history("automation.licht", [run("r1", "running")]));
    await traces.load("automation.licht");
    traces.showOnFlow("r1");

    fetchRunHistory.mockResolvedValueOnce(history("automation.licht", [run("r1", "finished")]));
    await traces.refreshRuns("automation.licht");

    expect(traces.current?.runs[0]?.result).toBe("finished");
    expect(traces.shownRunId).toBe("r1");
  });

  it("reloads nothing for a run of another entry", async () => {
    const traces = useTracesStore();
    fetchRunHistory.mockResolvedValueOnce(history("automation.licht", []));
    await traces.load("automation.licht");

    await traces.refreshRuns("automation.flur");

    expect(fetchRunHistory).toHaveBeenCalledTimes(1);
  });

  it("start and end of a run close together: asks once more after the first answer, the end wins", async () => {
    const traces = useTracesStore();
    fetchRunHistory.mockResolvedValueOnce(history("automation.licht", []));
    await traces.load("automation.licht");
    const atStart = later();
    const atEnd = later();
    fetchRunHistory.mockReturnValueOnce(atStart.promise).mockReturnValueOnce(atEnd.promise);

    const first = traces.refreshRuns("automation.licht");
    const second = traces.refreshRuns("automation.licht");
    expect(fetchRunHistory).toHaveBeenCalledTimes(2);
    atStart.arrive(history("automation.licht", [run("r1", "running")]));
    atEnd.arrive(history("automation.licht", [run("r1", "finished")]));
    await Promise.all([first, second]);

    expect(fetchRunHistory).toHaveBeenCalledTimes(3);
    expect(traces.current?.runs[0]?.result).toBe("finished");
    expect(traces.isLoading).toBe(false);
  });
});

/** Whether a run goes onto the blocks shown now (0.17.3, counter-review of old runs, finding 1). */
describe("tracesStore.fitOf", () => {
  const entityId = "automation.licht";
  const config = { alias: "Licht", actions: [{ action: "light.turn_on" }] };

  beforeEach(() => {
    setActivePinia(createPinia());
    fetchRunHistory.mockReset();
  });

  async function loaded() {
    useEditorStore().flow = {
      entityId,
      kind: "automation",
      config,
      entityNames: {},
      isEditable: true,
    };
    fetchRunHistory.mockResolvedValueOnce({
      ...history(entityId, [run("r1", "finished")]),
      todaysConfig: config,
    });
    const traces = useTracesStore();
    await traces.load(entityId);
    return traces;
  }

  it("puts a run on the flow it was compared with", async () => {
    const traces = await loaded();

    expect(traces.fitOf(traces.current!.runs[0]!)).toBe("current");
  });

  it("puts none on unsaved values of a blueprint: they may stand in the blocks", async () => {
    const traces = await loaded();
    useDraftsStore().keepBlueprintValues({ entityId, saved: { door: "a" }, value: { door: "b" } });

    expect(traces.fitOf(traces.current!.runs[0]!)).toBe("unsaved");
  });

  // Session 214, finding A: the values page shows new values before HA reloaded its filled-in flow
  it("puts none on the flow after saved values of a blueprint until HA hands out the new one", async () => {
    const traces = await loaded();
    const editor = useEditorStore();
    const flowOf = (next: Record<string, unknown>) => ({ ...editor.flow!, config: next });
    const newer = {
      ...config,
      actions: [{ action: "light.turn_on", target: { entity_id: "light.flur" } }],
    };

    traces.noteValuesSaved(entityId);
    expect(traces.fitOf(traces.current!.runs[0]!)).toBe("older");

    // HA still reloading: its old flow answered again keeps it waiting, nothing is read again
    editor.flow = flowOf({ ...config });
    await Promise.resolve();
    expect(traces.fitOf(traces.current!.runs[0]!)).toBe("older");
    expect(fetchRunHistory).toHaveBeenCalledTimes(1);

    // HA's new flow: the runs are read again and fit once compared with it
    fetchRunHistory.mockResolvedValueOnce({
      ...history(entityId, [run("r1", "finished")]),
      todaysConfig: newer,
    });
    editor.flow = flowOf(newer);
    await flushPromises();
    expect(fetchRunHistory).toHaveBeenCalledTimes(2);
    expect(traces.fitOf(traces.current!.runs[0]!)).toBe("current");
  });

  it("reads nothing again for a new flow of another entry", async () => {
    const traces = await loaded();

    useEditorStore().flow = {
      entityId: "automation.flur",
      kind: "automation",
      config: {},
      entityNames: {},
      isEditable: true,
    };
    await Promise.resolve();

    expect(fetchRunHistory).toHaveBeenCalledTimes(1);
    expect(traces.fitOf(traces.current!.runs[0]!)).toBe("older");
  });
});

describe("tracesStore.showAgain (an open tab comes back with its run)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    fetchRunHistory.mockReset();
  });

  it("shows the run once the runs are there, and counts no new showing", async () => {
    const traces = useTracesStore();
    fetchRunHistory.mockResolvedValue(history("automation.a", [run("r1", "finished")]));

    await traces.showAgain({ entityId: "automation.a", runId: "r1" });

    expect(traces.shownRunId).toBe("r1");
    expect(traces.current?.entityId).toBe("automation.a");
    expect(traces.showings).toBe(0);
    expect(traces.isShownAgain).toBe(true);
  });

  it("keeps the run when the runs are asked for again before the first answer", async () => {
    const traces = useTracesStore();
    fetchRunHistory.mockResolvedValue(history("automation.a", [run("r1", "running")]));

    const first = traces.showAgain({ entityId: "automation.a", runId: "r1" });
    await traces.refresh();
    await first;

    expect(traces.shownRunId).toBe("r1");
  });

  it("another entry shows no run, and a run picked now counts as before", async () => {
    const traces = useTracesStore();
    fetchRunHistory.mockImplementation((id) => Promise.resolve(history(id, [])));
    await traces.showAgain({ entityId: "automation.a", runId: "r1" });

    await traces.load("automation.b");
    expect(traces.shownRunId).toBeNull();

    traces.showOnFlow("r2");
    expect(traces.showings).toBe(1);
    expect(traces.isShownAgain).toBe(false);
  });
});
