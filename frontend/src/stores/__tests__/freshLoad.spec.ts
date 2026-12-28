import { flushPromises } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";

import { createFreshLoad } from "../freshLoad";

describe("createFreshLoad", () => {
  function setup() {
    const answers: { arrive: () => void; fail: () => void }[] = [];
    const read = vi.fn<() => Promise<void>>(
      () =>
        new Promise((resolve, reject) =>
          answers.push({ arrive: resolve, fail: () => reject(new Error("away")) }),
        ),
    );
    const onError = vi.fn<(error: unknown) => void>();
    return { ...createFreshLoad({ read, onError }), read, onError, answers };
  }

  it("asks once more for all who asked meanwhile, and loads until that answer is there", async () => {
    const { load, isLoading, read, answers } = setup();
    void load();
    const later = [load(), load(), load()];
    expect(read).toHaveBeenCalledTimes(1);

    answers[0]?.arrive();
    await flushPromises();
    expect(read).toHaveBeenCalledTimes(2);
    expect(isLoading.value).toBe(true);

    answers[1]?.arrive();
    await Promise.all(later);
    expect(isLoading.value).toBe(false);
    // Nobody asked since: no circle
    await flushPromises();
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("owes an answer after a failed try, until one is there", async () => {
    const { load, loadIfOwed, isLoading, onError, read, answers } = setup();
    loadIfOwed();
    expect(read).not.toHaveBeenCalled();

    const failed = load();
    answers[0]?.fail();
    await failed;
    expect(onError).toHaveBeenCalledOnce();
    expect(isLoading.value).toBe(false);

    loadIfOwed();
    expect(read).toHaveBeenCalledTimes(2);
    answers[1]?.arrive();
    await flushPromises();
    loadIfOwed();
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("goes on after a failed try when somebody asked meanwhile", async () => {
    const { load, read, answers } = setup();
    void load();
    const second = load();
    answers[0]?.fail();
    await flushPromises();
    expect(read).toHaveBeenCalledTimes(2);
    answers[1]?.arrive();
    await second;
  });
});
