import type { RunChange, RunState } from "./flow-run.model";
import { hasOwnStart, isFull, isNotStarted, isRefused } from "./run-refusal";

const EARLIER = "2026-12-20T10:00:00.000001+00:00";
const LATER = "2026-12-20T10:00:05.000002+00:00";

function state(overrides: Partial<RunState> = {}): RunState {
  return { mode: "single", running: 1, max: null, lastTriggered: EARLIER, ...overrides };
}

function change(overrides: Partial<RunChange> = {}): RunChange {
  return { state: state(), isStart: true, causedBy: ["call-1"], ...overrides };
}

describe("isFull", () => {
  it.each([
    ["single, idle", { mode: "single", running: 0 }, false],
    ["single, running", { mode: "single", running: 1 }, true],
    ["restart, running", { mode: "restart", running: 1 }, false],
    ["queued below its limit", { mode: "queued", running: 1, max: 2 }, false],
    ["queued at its limit", { mode: "queued", running: 2, max: 2 }, true],
    ["parallel at its limit", { mode: "parallel", running: 10, max: 10 }, true],
    ["parallel without a limit named", { mode: "parallel", running: 10, max: null }, false],
    ["a mode HA may add", { mode: "other", running: 5, max: 5 }, false],
    ["no mode named", { mode: null, running: 5 }, false],
  ])("%s", (_name, overrides, expected) => {
    expect(isFull(state(overrides))).toBe(expected);
  });
});

describe("hasOwnStart", () => {
  it("knows our run by the ID of the call, an automation's as the parent", () => {
    const changes = [change({ causedBy: ["run-1", "call-1"] })];

    expect(hasOwnStart({ callId: "call-1", changes })).toBe(true);
  });

  it("does not take somebody else's start, nor another change of ours", () => {
    const changes = [change({ causedBy: ["call-2"] }), change({ isStart: false })];

    expect(hasOwnStart({ callId: "call-1", changes })).toBe(false);
  });
});

describe("isNotStarted", () => {
  const idle = state({ running: 0 });

  it("is sure when HA reported no start and still names the same one", () => {
    const notLoaded = state({ mode: null, running: 0, lastTriggered: null });

    expect(isNotStarted({ before: idle, after: idle, changes: [] })).toBe(true);
    expect(isNotStarted({ before: notLoaded, after: notLoaded, changes: [] })).toBe(true);
    expect(isNotStarted({ before: idle, after: idle, changes: [change({ isStart: false })] })).toBe(
      true,
    );
  });

  it("claims nothing when something started, reported or missed", () => {
    const later = state({ running: 0, lastTriggered: LATER });

    expect(isNotStarted({ before: idle, after: idle, changes: [change()] })).toBe(false);
    expect(isNotStarted({ before: idle, after: later, changes: [] })).toBe(false);
  });
});

describe("isRefused", () => {
  it("is sure when there was no room and nothing started since", () => {
    expect(isRefused({ latest: state(), after: state() })).toBe(true);
    // The run in the way may be over by the time we ask again
    expect(isRefused({ latest: state(), after: state({ running: 0 }) })).toBe(true);
  });

  it("claims nothing when there was room", () => {
    const idle = state({ running: 0 });

    expect(isRefused({ latest: idle, after: idle })).toBe(false);
  });

  it("claims nothing when a start was missed", () => {
    expect(isRefused({ latest: state(), after: state({ lastTriggered: LATER }) })).toBe(false);
  });
});
