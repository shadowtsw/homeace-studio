import { flushPromises } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope, ref } from "vue";

import { ApiError } from "@/services/api";
import { useEntriesStore } from "@/stores/entriesStore";
import type { Entry } from "@/types/entry";
import { LIST_STATE } from "@/utils/live/haList";

import { useSettingsLoad } from "../useSettingsLoad";

const AWAY = new ApiError("HA_UNREACHABLE", 503);

function setup() {
  const open = ref("scene.a");
  const fetch = vi.fn<(entityId: string) => Promise<string>>();
  const show = vi.fn<(answer: string, entityId: string) => void>();
  const form = effectScope().run(() =>
    useSettingsLoad({ entityId: () => open.value, fetch, show }),
  );
  if (!form) throw new Error("no scope");
  const freshList = async (): Promise<void> => {
    useEntriesStore().entries = [{ entityId: "scene.a" } as Entry];
    await flushPromises();
  };
  return { open, fetch, show, form, freshList };
}

describe("useSettingsLoad", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("HA was starting: the form comes by itself with the next list, and says the error until then", async () => {
    const { fetch, show, form, freshList } = setup();
    fetch.mockRejectedValue(AWAY);
    await form.load();
    await flushPromises();
    expect(form.hasError.value).toBe(true);

    let answer: (value: string) => void = () => undefined;
    fetch.mockReturnValueOnce(new Promise((done) => (answer = done)));
    await freshList();
    // Quiet: no flicker between "loading" and the error during the seconds of a start
    expect([form.isLoading.value, form.hasError.value]).toEqual([false, true]);

    answer("values");
    await flushPromises();
    expect(show).toHaveBeenCalledExactlyOnceWith("values", "scene.a");
    expect(form.hasError.value).toBe(false);
  });

  it("read from a starting HA: once more when it is done, for the names it did not have yet", async () => {
    const { fetch, show, form, freshList } = setup();
    useEntriesStore().listState = LIST_STATE.starting;
    fetch.mockResolvedValueOnce("light.bed").mockResolvedValue("Bed Light");
    await form.load();
    await freshList();
    expect(fetch).toHaveBeenCalledTimes(1);

    useEntriesStore().listState = LIST_STATE.whole;
    await freshList();
    await freshList();
    expect(show.mock.calls.map(([answer]) => answer)).toEqual(["light.bed", "Bed Light"]);
    expect(form.isLoading.value).toBe(false);
  });

  it("a real error stays: no list makes it ask again", async () => {
    const { fetch, form, freshList } = setup();
    fetch.mockRejectedValue(new ApiError("INTERNAL_ERROR", 500));
    await form.load();
    await freshList();
    await freshList();

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(form.hasError.value).toBe(true);
  });

  it("drops the answer for an entry that is no longer open; the next one keeps loading", async () => {
    const { open, fetch, show, form } = setup();
    let answer: (value: string) => void = () => undefined;
    fetch.mockReturnValueOnce(new Promise((done) => (answer = done)));
    const first = form.load();
    open.value = "scene.b";
    fetch.mockReturnValueOnce(new Promise(() => undefined));
    void form.load();
    answer("of a");
    await first;

    expect(show).not.toHaveBeenCalled();
    expect(form.isLoading.value).toBe(true);
  });
});
