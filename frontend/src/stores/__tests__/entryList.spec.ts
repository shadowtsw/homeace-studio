import { beforeEach, describe, expect, it, vi } from "vitest";

import { fetchEntries } from "@/services/entriesService";
import type { Entry } from "@/types/entry";

import { createEntryList } from "../entryList";

vi.mock("@/services/entriesService", () => ({ fetchEntries: vi.fn<() => Promise<Entry[]>>() }));

const SWITCHED = { switched: ["automation.flur"] };

function entry(state: string, extra: Partial<Entry> = {}): Entry {
  return { entityId: "automation.flur", kind: "automation", state, ...extra } as Entry;
}

/** The next request; it is answered or fails only when the test says so. */
function request() {
  const { promise, resolve, reject } = Promise.withResolvers<Entry[]>();
  vi.mocked(fetchEntries).mockReturnValueOnce(promise as never);
  return { answer: (list: Entry[]) => resolve(list), fail: () => reject(new Error("no answer")) };
}

beforeEach(() => {
  vi.mocked(fetchEntries).mockReset();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("createEntryList: a quiet request beside 'Erneut versuchen'", () => {
  it("shows the good answer that comes after the quiet one failed", async () => {
    const list = createEntryList();
    const again = request();
    const quiet = request();
    const loaded = list.load();
    const refreshed = list.refresh();

    quiet.fail();
    await refreshed;
    // Its own answer is still on its way: nothing has failed that the user asked for
    expect(list.hasLoadError.value).toBe(false);

    again.answer([entry("on")]);
    await loaded;
    expect(list.entries.value).toHaveLength(1);
    expect(list.hasLoadError.value).toBe(false);
  });

  it("shows the good answer that came first, once the quiet one fails", async () => {
    const list = createEntryList();
    const again = request();
    const quiet = request();
    const loaded = list.load();
    const refreshed = list.refresh();

    again.answer([entry("on")]);
    await loaded;
    // The newer one may bring a newer list: the page waits for it, and says that it does
    expect(list.entries.value).toEqual([]);
    expect(list.isLoading.value).toBe(true);

    quiet.fail();
    await refreshed;
    expect(list.entries.value).toHaveLength(1);
    expect(list.hasLoadError.value).toBe(false);
    expect(list.isLoading.value).toBe(false);
  });

  it("still owes what the failed one was asked for", async () => {
    const list = createEntryList();
    const again = request();
    const quiet = request();
    const loaded = list.load();
    const refreshed = list.refresh(SWITCHED);
    quiet.fail();
    again.answer([entry("off")]);
    await Promise.all([loaded, refreshed]);

    expect(list.news.changeCount.value).toBe(1);
    expect(list.news.switched.value).toEqual([]);
    expect(list.news.isOwed()).toBe(true);

    request().answer([entry("on")]);
    list.refreshIfOwed();
    await vi.waitFor(() => expect(list.news.switched.value).toEqual(SWITCHED.switched));
    expect(list.news.changeCount.value).toBe(1);
  });

  it("says 'Keine Verbindung' when both fail, whichever fails first", async () => {
    for (const isQuietFirst of [true, false]) {
      const list = createEntryList();
      const again = request();
      const quiet = request();
      const both = Promise.all([list.load(), list.refresh()]);

      (isQuietFirst ? quiet : again).fail();
      (isQuietFirst ? again : quiet).fail();
      await both;
      expect(list.hasLoadError.value).toBe(true);
      expect(list.isLoading.value).toBe(false);
    }
  });

  it("never puts the answer of 'Erneut versuchen' in place of a newer one", async () => {
    const list = createEntryList();
    const again = request();
    const quiet = request();
    const both = Promise.all([list.load(), list.refresh()]);

    quiet.answer([entry("on")]);
    again.answer([entry("off")]);
    await both;
    expect(list.entries.value[0]?.state).toBe("on");
  });
});
