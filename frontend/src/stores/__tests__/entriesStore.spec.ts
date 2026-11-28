import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ENTRY_ACTION } from "@/constants/entries";
import { fetchEntries, runEntryAction } from "@/services/entriesService";
import { useEntriesStore } from "@/stores/entriesStore";
import type { Entry } from "@/types/entry";

vi.mock("@/services/entriesService", () => ({
  fetchEntries: vi.fn<() => Promise<Entry[]>>(),
  runEntryAction: vi.fn<() => Promise<void>>(),
  moveEntry: vi.fn<() => Promise<void>>(),
  updateEntry: vi.fn<() => Promise<Entry>>(),
  updateEntryExtras: vi.fn<() => Promise<void>>(),
}));

function entry(state: string): Entry {
  return { entityId: "automation.flur", state } as Entry;
}

/** An answer that arrives only when the test says so. */
function later(): { promise: Promise<void>; arrive: () => void; fail: (error: Error) => void } {
  let arrive!: () => void;
  let fail!: (error: Error) => void;
  const promise = new Promise<void>((resolve, reject) => {
    arrive = resolve;
    fail = reject;
  });

  return { promise, arrive, fail };
}

describe("entriesStore.runAction (switches answer at once, decision 28.11.2026)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.mocked(fetchEntries).mockReset();
    vi.mocked(runEntryAction).mockReset();
  });

  it("shows the new position before HA answers and keeps the entry pending", async () => {
    const store = useEntriesStore();
    store.entries = [entry("off")];
    const answer = later();
    vi.mocked(runEntryAction).mockReturnValue(answer.promise);
    vi.mocked(fetchEntries).mockResolvedValue([entry("on")]);

    const done = store.runAction({ entityId: "automation.flur", action: ENTRY_ACTION.turnOn });

    expect(store.entries[0]?.state).toBe("on");
    expect(store.pendingActions["automation.flur"]).toBe(ENTRY_ACTION.turnOn);

    answer.arrive();
    await done;
    expect(store.entries[0]?.state).toBe("on");
    expect(store.pendingActions["automation.flur"]).toBeUndefined();
  });

  it("goes back when HA refuses, and passes the error on", async () => {
    const store = useEntriesStore();
    store.entries = [entry("on")];
    vi.mocked(runEntryAction).mockRejectedValue(new Error("refused"));

    await expect(
      store.runAction({ entityId: "automation.flur", action: ENTRY_ACTION.turnOff }),
    ).rejects.toThrow("refused");

    expect(store.entries[0]?.state).toBe("on");
    expect(store.pendingActions["automation.flur"]).toBeUndefined();
  });

  it("leaves the state alone for 'Ausführen' and ignores a second action while one waits", async () => {
    const store = useEntriesStore();
    store.entries = [entry("on")];
    const answer = later();
    vi.mocked(runEntryAction).mockReturnValue(answer.promise);
    vi.mocked(fetchEntries).mockResolvedValue([entry("on")]);

    const done = store.runAction({ entityId: "automation.flur", action: ENTRY_ACTION.run });
    await store.runAction({ entityId: "automation.flur", action: ENTRY_ACTION.turnOff });

    expect(store.entries[0]?.state).toBe("on");
    expect(runEntryAction).toHaveBeenCalledTimes(1);

    answer.arrive();
    await done;
  });
});
