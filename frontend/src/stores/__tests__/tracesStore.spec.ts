import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Run, RunHistory } from "@/services/tracesService";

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

  it("never lets an older answer replace a newer one (start and end of a run close together)", async () => {
    const traces = useTracesStore();
    fetchRunHistory.mockResolvedValueOnce(history("automation.licht", []));
    await traces.load("automation.licht");
    const atStart = later();
    const atEnd = later();
    fetchRunHistory.mockReturnValueOnce(atStart.promise).mockReturnValueOnce(atEnd.promise);

    const first = traces.refreshRuns("automation.licht");
    const second = traces.refreshRuns("automation.licht");
    atEnd.arrive(history("automation.licht", [run("r1", "finished")]));
    await second;
    atStart.arrive(history("automation.licht", [run("r1", "running")]));
    await first;

    expect(traces.current?.runs[0]?.result).toBe("finished");
    expect(traces.isLoading).toBe(false);
  });
});
