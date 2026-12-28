import { beforeEach, describe, expect, it, vi } from "vitest";

import { fetchEntries } from "@/services/entriesService";
import type { Entry } from "@/types/entry";
import type { LiveState } from "@/utils/live/liveStates";

import { createEntryList } from "../entryList";

vi.mock("@/services/entriesService", () => ({ fetchEntries: vi.fn<() => Promise<Entry[]>>() }));

const SWITCHED = { switched: ["automation.flur"] };

function entry(state: string, extra: Partial<Entry> = {}): Entry {
  return { entityId: "automation.flur", kind: "automation", state, ...extra } as Entry;
}

/** The next request; it is answered or fails only when the test says so. */
function request() {
  let answer: (list: Entry[]) => void = () => undefined;
  let fail: () => void = () => undefined;
  const promise = new Promise<Entry[]>((resolve, reject) => {
    answer = resolve;
    fail = () => reject(new Error("no answer"));
  });
  vi.mocked(fetchEntries).mockReturnValueOnce(promise as never);
  return { answer: (list: Entry[]) => answer(list), fail: () => fail() };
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

describe("createEntryList: values of helpers HA does not manage itself (Fund 138)", () => {
  const group = (state: string): Entry =>
    entry(state, { entityId: "light.alle", kind: "helper", domain: "light", isGroupHelper: true });
  const value = (entityId: string, state: string): LiveState => ({
    entityId,
    state,
    unit: null,
    deviceClass: null,
  });

  async function listOf(...entries: Entry[]) {
    const list = createEntryList();
    request().answer(entries);
    await list.load();
    return list;
  }

  it("writes them in place: no request, no news of a change, no new list", async () => {
    const list = await listOf(group("off"));
    const before = list.entries.value;

    list.applyStates([value("light.alle", "on"), value("light.fremd", "on")]);

    expect(list.entries.value[0]?.state).toBe("on");
    expect(list.entries.value).toBe(before);
    expect(list.news.changeCount.value).toBe(1);
    expect(list.news.switched.value).toEqual([]);
    expect(fetchEntries).toHaveBeenCalledTimes(1);
  });

  it("leaves everything alone that has a message of its own", async () => {
    const list = await listOf(
      entry("on", { domain: "automation" }),
      entry("on", { entityId: "input_boolean.gast", kind: "helper", domain: "input_boolean" }),
    );

    list.applyStates([value("automation.flur", "off"), value("input_boolean.gast", "off")]);

    expect(list.entries.value.map(({ state }) => state)).toEqual(["on", "on"]);
  });

  it("keeps a value that came while the list was read: the answer may be older", async () => {
    const list = await listOf(group("off"));
    const slow = request();
    const refreshed = list.refresh();

    list.applyStates([value("light.alle", "on")]);
    slow.answer([group("off")]);
    await refreshed;
    expect(list.entries.value[0]?.state).toBe("on");

    // Only for that answer: the next one was asked for later and knows it
    request().answer([group("off")]);
    await list.refresh();
    expect(list.entries.value[0]?.state).toBe("off");
  });
});
