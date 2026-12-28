import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  ApiError,
  NETWORK_ERROR_ID,
  NO_ANSWER_ERROR_ID,
  apiFetch,
  apiFetchList,
} from "@/services/api";
import { GIVE_UP_REQUEST_MS, SLOW_REQUEST_MS, watchRequests } from "@/services/requestWatch";

/** A fetch that answers only when the test says so, and stops when HomeAce gives up. */
function hangingFetch(): { answer: (data: unknown) => void } {
  let answer!: (data: unknown) => void;
  vi.stubGlobal(
    "fetch",
    vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((resolve, reject) => {
          answer = (data) =>
            resolve(new Response(JSON.stringify({ message: "OK", error: false, data })));
          init.signal?.addEventListener("abort", () => reject(new DOMException("", "AbortError")));
        }),
    ),
  );

  return { answer: (data) => answer(data) };
}

describe("apiFetchList: whether HA was still starting (0.18)", () => {
  afterEach(() => void vi.unstubAllGlobals());

  it.each([
    [{ isHaStarting: true }, true],
    [{}, undefined],
    [{ isHaStarting: "yes" }, undefined],
  ])("%j beside the data", async (more, expected) => {
    const body = { message: "OK", error: false, data: ["a"], ...more };
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify(body)));

    const list = await apiFetchList<string>({ path: "/entries" });
    expect([...list]).toEqual(["a"]);
    expect(list.isHaStarting).toBe(expected);
  });

  it("the new entity IDs beside the data, checked", async () => {
    const renamed = [{ from: "light.a", to: "light.b" }, { from: "<b>" }];
    const body = { message: "OK", error: false, data: ["b"], renamed };
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify(body)));

    const list = await apiFetchList<string>({ path: "/entries" });
    expect(list.renamed).toEqual([{ from: "light.a", to: "light.b" }]);
  });
});

describe("apiFetch: long waits (decision 28.11.2026)", () => {
  const onSlow = vi.fn<() => void>();
  const onGiveUp = vi.fn<() => void>();

  beforeEach(() => {
    vi.useFakeTimers();
    onSlow.mockReset();
    onGiveUp.mockReset();
    watchRequests({ onSlow, onGiveUp });
  });

  afterEach(() => {
    watchRequests(null);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("says nothing when the answer comes in time", async () => {
    const { answer } = hangingFetch();
    const result = apiFetch<number>({ path: "/x" });

    await vi.advanceTimersByTimeAsync(SLOW_REQUEST_MS - 1);
    answer(42);

    await expect(result).resolves.toBe(42);
    await vi.advanceTimersByTimeAsync(GIVE_UP_REQUEST_MS);
    expect(onSlow).not.toHaveBeenCalled();
    expect(onGiveUp).not.toHaveBeenCalled();
  });

  it("says once that HA is slow and keeps waiting", async () => {
    const { answer } = hangingFetch();
    const result = apiFetch<number>({ path: "/x" });

    await vi.advanceTimersByTimeAsync(SLOW_REQUEST_MS);
    expect(onSlow).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(SLOW_REQUEST_MS * 2);
    expect(onSlow).toHaveBeenCalledTimes(1);

    answer(7);
    await expect(result).resolves.toBe(7);
    expect(onGiveUp).not.toHaveBeenCalled();
  });

  it("gives up after the limit with NO_ANSWER and says so", async () => {
    hangingFetch();
    const result = apiFetch<number>({ path: "/x" });
    const failed = result.catch((caught: unknown) => caught);

    await vi.advanceTimersByTimeAsync(GIVE_UP_REQUEST_MS);

    expect(await failed).toMatchObject({ messageId: NO_ANSWER_ERROR_ID });
    expect(onGiveUp).toHaveBeenCalledTimes(1);
  });

  it("keeps NETWORK_ERROR for a request that fails before the limit", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new TypeError("offline"))),
    );

    const error = await apiFetch({ path: "/x" }).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).messageId).toBe(NETWORK_ERROR_ID);
    expect(onGiveUp).not.toHaveBeenCalled();
  });
});
