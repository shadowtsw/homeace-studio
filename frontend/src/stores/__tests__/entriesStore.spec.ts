import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ENTRY_ACTION } from "@/constants/entries";
import {
  fetchEntries,
  runEntryAction,
  updateEntry,
  updateEntryExtras,
} from "@/services/entriesService";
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
    // Ignored, and it says so: the caller shows no "ausgeführt" toast for it (review B3-01)
    await expect(
      store.runAction({ entityId: "automation.flur", action: ENTRY_ACTION.turnOff }),
    ).resolves.toBe(false);

    expect(store.entries[0]?.state).toBe("on");
    expect(runEntryAction).toHaveBeenCalledTimes(1);

    answer.arrive();
    await expect(done).resolves.toBe(true);
  });
});

describe("entriesStore loading", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.mocked(fetchEntries).mockReset();
  });

  it("never lets an older answer replace a newer list (review B3-02)", async () => {
    const store = useEntriesStore();
    let answerOld!: (entries: Entry[]) => void;
    let answerNew!: (entries: Entry[]) => void;
    vi.mocked(fetchEntries)
      .mockReturnValueOnce(new Promise((resolve) => (answerOld = resolve)))
      .mockReturnValueOnce(new Promise((resolve) => (answerNew = resolve)));

    // A live change reloads, a move reloads after it; the move's answer arrives first
    const older = store.refresh();
    const newer = store.refresh();
    answerNew([entry("on")]);
    await newer;
    answerOld([entry("off")]);
    await older;

    expect(store.entries).toEqual([entry("on")]);
  });
});

// Counter-review 286, finding 3: the answer went to whoever had the entity ID by then
describe("entriesStore: an answer that comes after the entity ID was handed on in HA", () => {
  const row = (registryId: string, entityId: string, more: Partial<Entry> = {}) =>
    ({ entityId, registryId, name: registryId, state: "off", ...more }) as Entry;
  const [A, A_OLD, B] = ["switch.a", "switch.a_old", "switch.b"] as const;

  it.each<
    [string, (store: ReturnType<typeof useEntriesStore>) => Promise<unknown>, Partial<Entry>]
  >([
    [
      "properties saved: they are the renamed one's",
      (store) => {
        vi.mocked(updateEntry).mockImplementation(async () => {
          await store.refresh();
          return row("one", A, { name: "New name" });
        });
        return store.updateEntry({ entityId: A, changes: { name: "New name" } });
      },
      { name: "New name" },
    ],
    [
      "a note HA refused: the renamed one has its old one back",
      (store) => {
        vi.mocked(updateEntryExtras).mockImplementation(async () => {
          await store.refresh();
          throw new Error("refused");
        });
        return store.updateExtras({ entityId: A, extras: { note: "New note" } }).catch(() => null);
      },
      {},
    ],
    [
      "switching on refused: the renamed one is off again",
      (store) => {
        vi.mocked(runEntryAction).mockImplementation(async () => {
          await store.refresh();
          store.entries = store.entries.map((item) => ({ ...item, state: "on" }));
          throw new Error("refused");
        });
        return store.runAction({ entityId: A, action: ENTRY_ACTION.turnOn }).catch(() => null);
      },
      { state: "off" },
    ],
  ])("%s", async (_, act, more) => {
    setActivePinia(createPinia());
    const store = useEntriesStore();
    store.entries = [row("one", A), row("two", B)];
    vi.mocked(fetchEntries)
      .mockReset()
      .mockResolvedValue([row("one", A_OLD), row("two", A)]);
    await act(store);

    const other = store.entries.find(({ registryId }) => registryId === "two");
    expect(store.entries[0]).toMatchObject(row("one", A_OLD, more));
    expect(store.entries).toHaveLength(2);
    expect(other).toMatchObject({ entityId: A, name: "two" });
    // Switched on meanwhile: that is the other one's own state
    expect(other?.state).toBe("state" in more ? "on" : "off");
  });
});

describe("entriesStore.removing and takeOwnRemoval (HomeAce's own removals)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  const REMOVAL = { reason: "delete", opens: null } as const;

  it("marks the entity while the work runs", async () => {
    const store = useEntriesStore();
    store.entries = [entry("on")];
    const answer = later();

    const done = store.removing({
      entityId: "automation.flur",
      removal: REMOVAL,
      work: () => answer.promise,
    });

    expect(store.isRemoving("automation.flur")).toBe(true);
    answer.arrive();
    await done;
  });

  it("keeps the mark until the list shows the entry gone, then hands it over once", async () => {
    const store = useEntriesStore();
    store.entries = [entry("on")];

    await store.removing({ entityId: "automation.flur", removal: REMOVAL, work: async () => {} });

    // The row is still in the list: the mark waits for it to leave
    expect(store.isRemoving("automation.flur")).toBe(true);
    expect(store.takeOwnRemoval("automation.flur")).toEqual(REMOVAL);
    expect(store.takeOwnRemoval("automation.flur")).toBeNull();
    expect(store.isRemoving("automation.flur")).toBe(false);
  });

  it("drops the mark at once when the entry is already gone from the list", async () => {
    const store = useEntriesStore();
    store.entries = [];

    await store.removing({ entityId: "light.plain", removal: REMOVAL, work: async () => {} });

    expect(store.isRemoving("light.plain")).toBe(false);
    expect(store.takeOwnRemoval("light.plain")).toBeNull();
  });

  it("drops the mark and passes the error on when the work fails", async () => {
    const store = useEntriesStore();
    store.entries = [entry("on")];

    await expect(
      store.removing({
        entityId: "automation.flur",
        removal: REMOVAL,
        work: () => Promise.reject(new Error("HA says no")),
      }),
    ).rejects.toThrow("HA says no");

    expect(store.isRemoving("automation.flur")).toBe(false);
  });

  it("gives back the work's result and keeps the reason of a rename", async () => {
    const store = useEntriesStore();
    store.entries = [entry("on")];

    const result = await store.removing({
      entityId: "automation.flur",
      removal: { reason: "rename" },
      work: async () => 42,
    });

    expect(result).toBe(42);
    expect(store.takeOwnRemoval("automation.flur")).toEqual({ reason: "rename" });
  });
});
