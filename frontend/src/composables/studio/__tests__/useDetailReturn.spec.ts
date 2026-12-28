// @vitest-environment jsdom
import { flushPromises } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope, nextTick, ref, type EffectScope } from "vue";

import { DETAIL_CACHE_MAX_AGE_MS, DETAIL_CACHE_SWEEP_MS } from "@/constants/detailCache";
import { useDependenciesStore } from "@/stores/dependenciesStore";
import { useDetailCacheStore } from "@/stores/detailCacheStore";
import { useStudioStore } from "@/stores/studioStore";

import { useDetailReturn } from "../useDetailReturn";

const visibility = ref("visible");
const isFocused = ref(true);
vi.mock("@vueuse/core", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@vueuse/core")>()),
  useDocumentVisibility: () => visibility,
  useWindowFocus: () => isFocused,
}));
const ask = vi.hoisted(() => vi.fn<(entityId: string) => Promise<object>>());
vi.mock("@/services/dependenciesService", () => ({ fetchDependencies: ask }));
const isDragging = ref(false);
vi.mock("@/composables/dragDrop/useDragSession", () => ({
  useDragSession: () => ({ active: isDragging }),
}));

const A = "automation.a";
const B = "automation.b";
let scope: EffectScope;
/** Something is done in the window. */
const fire = (type: string): void => void window.dispatchEvent(new Event(type));

/** The window goes away and comes back after this long. */
async function away(ms: number, { isHidden = true } = {}): Promise<void> {
  if (isHidden) visibility.value = "hidden";
  isFocused.value = false;
  await nextTick();
  vi.advanceTimersByTime(ms);
  visibility.value = "visible";
  isFocused.value = true;
  await flushPromises();
}

beforeEach(async () => {
  vi.useFakeTimers();
  setActivePinia(createPinia());
  visibility.value = "visible";
  isFocused.value = true;
  isDragging.value = false;

  ask.mockReset();
  ask.mockImplementation(async (entityId) => ({ entityId, usedBy: [] }));
  await useDependenciesStore().load(B);
  await useDependenciesStore().load(A);
  useStudioStore().selectEntry(A);
  ask.mockClear();
  scope = effectScope();
  scope.run(useDetailReturn);
});
afterEach(() => {
  scope.stop();
  vi.useRealTimers();
});

describe("useDetailReturn", () => {
  it("back after more than an hour: the open entry is asked about once (U77)", async () => {
    await away(DETAIL_CACHE_MAX_AGE_MS);

    expect(ask.mock.calls).toEqual([[A]]);
  });

  it("the same when the window only gets the focus back (second screen)", async () => {
    await away(DETAIL_CACHE_MAX_AGE_MS, { isHidden: false });

    expect(ask.mock.calls).toEqual([[A]]);
  });

  it("back earlier: nothing is asked, and the hour starts again", async () => {
    await away(DETAIL_CACHE_MAX_AGE_MS - 1);
    await away(DETAIL_CACHE_MAX_AGE_MS - 1);

    expect(ask).not.toHaveBeenCalled();
  });

  it("whoever works for an hour is never interrupted (U79)", async () => {
    isFocused.value = false;
    await nextTick();
    for (const type of ["input", "change", "keydown", "pointerdown"]) {
      vi.advanceTimersByTime(DETAIL_CACHE_MAX_AGE_MS - 1);
      fire(type);
      await nextTick();
    }
    isFocused.value = true;
    await flushPromises();

    expect(ask).not.toHaveBeenCalled();
  });

  it("an hour without a touch in a window that never lost the focus: the next one asks", async () => {
    vi.advanceTimersByTime(DETAIL_CACHE_MAX_AGE_MS);
    fire("pointerdown");
    await flushPromises();

    expect(ask.mock.calls).toEqual([[A]]);
  });

  it("during a drag it waits for its end", async () => {
    isDragging.value = true;
    await away(DETAIL_CACHE_MAX_AGE_MS);
    expect(ask).not.toHaveBeenCalled();

    isDragging.value = false;
    await flushPromises();
    expect(ask).toHaveBeenCalledOnce();
  });

  it("what nobody used for an hour is thrown away, HA is not asked for that (U80)", async () => {
    isFocused.value = false;
    await nextTick();
    vi.advanceTimersByTime(DETAIL_CACHE_MAX_AGE_MS + DETAIL_CACHE_SWEEP_MS);

    // The one on the page stays, or nobody knew that it is from before
    expect(useDetailCacheStore().size()).toBe(1);
    expect(ask).not.toHaveBeenCalled();

    isFocused.value = true;
    await flushPromises();
    expect(ask.mock.calls).toEqual([[A]]);
  });

  it("hidden, the timer rests; back on screen it is made up for", async () => {
    visibility.value = "hidden";
    await nextTick();
    vi.advanceTimersByTime(2 * DETAIL_CACHE_MAX_AGE_MS);
    expect(useDetailCacheStore().size()).toBe(2);

    visibility.value = "visible";
    await flushPromises();
    expect(useDetailCacheStore().size()).toBe(1);
  });
});
