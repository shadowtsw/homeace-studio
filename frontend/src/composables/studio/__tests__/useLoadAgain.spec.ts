import { flushPromises } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope, ref } from "vue";

import { useEntriesStore } from "@/stores/entriesStore";
import type { Entry } from "@/types/entry";

import { useLoadAgain } from "../useLoadAgain";

/** A detail whose next tries end as the test says; `gate` holds a try back. */
function setup() {
  const entriesStore = useEntriesStore();
  const isFailed = ref(false);
  const state = { works: false, gate: null as Promise<void> | null };
  const load = vi.fn<() => Promise<void>>(async () => {
    const { works } = state;
    await state.gate;
    isFailed.value = !works;
  });
  const once = effectScope().run(() => useLoadAgain({ isFailed: () => isFailed.value, load }))!;
  const freshList = async (): Promise<void> => {
    entriesStore.entries = [{ entityId: "automation.a" } as Entry];
    await flushPromises();
  };
  return { isFailed, state, load, freshList, once };
}

describe("useLoadAgain: a detail that failed while HA was starting (finding 130)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("tries again with every fresh list until it is there, then no more", async () => {
    const { isFailed, state, load, freshList } = setup();
    await freshList();
    expect(load).not.toHaveBeenCalled();

    isFailed.value = true;
    await flushPromises();
    expect(load).toHaveBeenCalledTimes(1);

    await freshList();
    expect(load).toHaveBeenCalledTimes(2);

    state.works = true;
    await freshList();
    expect(isFailed.value).toBe(false);
    await freshList();
    expect(load).toHaveBeenCalledTimes(3);
  });

  it("never goes in a circle: without a fresh list a failed try is the last one", async () => {
    const { isFailed, load } = setup();
    isFailed.value = true;
    await flushPromises();
    isFailed.value = false;
    await flushPromises();
    isFailed.value = true;
    await flushPromises();

    expect(load).toHaveBeenCalledTimes(1);
  });

  it("asked to, it tries once more without a fresh list, and only what failed (Fund 146)", async () => {
    const { isFailed, state, load, once } = setup();
    once();
    await flushPromises();
    expect(load).not.toHaveBeenCalled();

    isFailed.value = true;
    await flushPromises();
    once();
    await flushPromises();
    expect(load).toHaveBeenCalledTimes(2);

    state.works = true;
    once();
    await flushPromises();
    once();
    await flushPromises();
    expect(load).toHaveBeenCalledTimes(3);
  });

  it("the list that came while a try was on its way counts: it may be the last one", async () => {
    const { isFailed, state, load, freshList } = setup();
    let open: () => void = () => undefined;
    state.gate = new Promise((done) => (open = done));
    isFailed.value = true;
    await flushPromises();
    // HA has started, says this list, but the try asked before
    await freshList();
    expect(load).toHaveBeenCalledTimes(1);

    state.works = true;
    open();
    await flushPromises();
    expect(load).toHaveBeenCalledTimes(2);
    expect(isFailed.value).toBe(false);
  });
});
