// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  provideSceneTrial,
  PUT_BACK_MS,
  putSceneTrialBack,
  type SceneTrial,
} from "@/services/sceneTrial";

const KEY = "k".repeat(43);

let takeBack: (() => void) | null = null;

function openEditor({
  isRunning,
  putBack,
}: {
  isRunning: boolean;
  putBack: SceneTrial["putBack"];
}) {
  const spy = vi.fn<SceneTrial["putBack"]>(putBack);
  takeBack = provideSceneTrial({
    isRunning: () => isRunning,
    putBack: spy,
    leavePage: () => undefined,
  });
  return spy;
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  takeBack?.();
  takeBack = null;
  vi.useRealTimers();
});

describe("putSceneTrialBack", () => {
  it("puts a running trial back with the given login, and asks nothing without one", async () => {
    const idle = openEditor({ isRunning: false, putBack: () => Promise.resolve() });
    await putSceneTrialBack(KEY);
    expect(idle).not.toHaveBeenCalled();

    const running = openEditor({ isRunning: true, putBack: () => Promise.resolve() });
    await putSceneTrialBack(KEY);
    expect(running).toHaveBeenCalledWith(KEY);
  });

  it("waits no longer than the limit when HA does not answer", async () => {
    openEditor({ isRunning: true, putBack: () => new Promise(() => undefined) });
    const done = vi.fn<() => void>();

    void putSceneTrialBack(KEY).then(done);
    await vi.advanceTimersByTimeAsync(PUT_BACK_MS - 1);
    expect(done).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(done).toHaveBeenCalled();
  });

  it("does not fail when putting back does", async () => {
    openEditor({ isRunning: true, putBack: () => Promise.reject(new Error("HA")) });

    await expect(putSceneTrialBack(KEY)).resolves.toBeUndefined();
  });

  it("forgets the editor that closed, not one opened since", async () => {
    openEditor({ isRunning: true, putBack: () => Promise.resolve() });
    const closeFirst = takeBack;
    const second = openEditor({ isRunning: true, putBack: () => Promise.resolve() });

    closeFirst?.();
    await putSceneTrialBack(KEY);
    expect(second).toHaveBeenCalledTimes(1);

    takeBack?.();
    await putSceneTrialBack(KEY);
    expect(second).toHaveBeenCalledTimes(1);
  });
});
