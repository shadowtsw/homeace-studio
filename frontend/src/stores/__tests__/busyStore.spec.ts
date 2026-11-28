import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";

import { useBusyStore } from "@/stores/busyStore";

describe("busyStore.track", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("marks the key while the work runs and frees it afterwards", async () => {
    const busy = useBusyStore();
    let seen = false;

    const result = await busy.track("duplicate:a", async () => {
      seen = busy.isBusy("duplicate:a");
      return 3;
    });

    expect(seen).toBe(true);
    expect(result).toBe(3);
    expect(busy.isBusy("duplicate:a")).toBe(false);
  });

  it("frees the key on an error too", async () => {
    const busy = useBusyStore();

    await expect(busy.track("save:a", () => Promise.reject(new Error("no")))).rejects.toThrow("no");

    expect(busy.isBusy("save:a")).toBe(false);
  });

  it("keeps other keys untouched", async () => {
    const busy = useBusyStore();
    let other = true;

    await busy.track("save:a", async () => {
      other = busy.isBusy("save:b");
    });

    expect(other).toBe(false);
  });
});
