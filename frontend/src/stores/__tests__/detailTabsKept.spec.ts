// @vitest-environment jsdom
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope, nextTick, watch, type EffectScope } from "vue";

import { FIRST_RETRY_MS, LAST_RETRY_MS, useListRetry } from "@/composables/studio/useListRetry";
import { PREFERENCES } from "@/constants/preferences";
import { ApiError, type HaList } from "@/services/api";
import { fetchEntities } from "@/services/editorService";
import { fetchEntries } from "@/services/entriesService";
import type { EntityOption } from "@/types/editor";
import type { Entry } from "@/types/entry";

import { useDetailTabsStore } from "../detailTabsStore";
import { useEntriesStore } from "../entriesStore";
import { useLookupsStore } from "../lookupsStore";
import { useStudioStore } from "../studioStore";
import { useToastStore } from "../toastStore";

vi.mock("@/services/entriesService", () => ({ fetchEntries: vi.fn<typeof fetchEntries>() }));
vi.mock("@/services/editorService", () => ({ fetchEntities: vi.fn<typeof fetchEntities>() }));

const { storageKey } = PREFERENCES.openTabs;
const A = "automation.a";
const B = "automation.b";
const YAML = "automation.yaml_without_id";
const LAMP = "light.lamp";
const ONE_GONE = "Ein Tab ist zu, weil sein Eintrag nicht mehr da ist.";

const entries = (...ids: string[]): HaList<Entry> =>
  ids.map((entityId) => ({ entityId, name: entityId, isInRegistry: entityId !== YAML }) as Entry);
const entities = (...ids: string[]): HaList<EntityOption> =>
  ids.map((entityId) => ({ entityId, name: entityId, isInRegistry: true }) as EntityOption);
/** With HA's own ID each: `[registryId, entityId]`, the name is the registry ID. */
const rows = <T>(...items: [string, string][]): HaList<T> =>
  items.map(([registryId, entityId]) => ({
    entityId,
    registryId,
    name: registryId.toUpperCase(),
    isInRegistry: true,
  })) as HaList<T>;
const starting = <T>(list: HaList<T>): HaList<T> => Object.assign(list, { isHaStarting: true });

const keep = (...ids: (string | null)[]) =>
  localStorage.setItem(storageKey, JSON.stringify({ v: 1, ids, active: ids.length - 1 }));
const keepRows = (...items: [string | null, string][]) =>
  localStorage.setItem(
    storageKey,
    JSON.stringify({
      v: 1,
      ids: items.map(([, entityId]) => entityId),
      registryIds: items.map(([registryId]) => registryId),
      active: items.length - 1,
    }),
  );
/** What the storage holds, without HA's own IDs: they have their own test. */
function kept() {
  const value = JSON.parse(localStorage.getItem(storageKey) ?? "null");
  delete value?.registryIds;
  return value;
}
const texts = () => useToastStore().toasts.map(({ text }) => text);

/** The page has settled and written what it keeps. */
async function settled(): Promise<void> {
  for (let tick = 0; tick < 3; tick++) await nextTick();
}

/** The page after a reload: nothing is loaded yet. */
function reload() {
  setActivePinia(createPinia());
  const tabs = useDetailTabsStore();
  return {
    tabs,
    studio: useStudioStore(),
    store: useEntriesStore(),
    lookups: useLookupsStore(),
    ids: () => tabs.tabs.map(({ entityId }) => entityId),
  };
}

beforeEach(() => {
  localStorage.clear();
  vi.mocked(fetchEntries).mockReset();
  vi.mocked(fetchEntities).mockReset().mockResolvedValue(entities());
});

describe("the open tabs after a reload (0.18)", () => {
  it("come back with the active one open", async () => {
    keep(A, LAMP, B);
    vi.mocked(fetchEntries).mockResolvedValue(entries(A, B));
    vi.mocked(fetchEntities).mockResolvedValue(entities(LAMP));
    const { tabs, studio, store, lookups, ids } = reload();

    expect(ids()).toEqual([A, LAMP, B]);
    expect(studio.selectedEntityId).toBe(B);
    expect(tabs.isWaitingFor(A)).toBe(true);

    await Promise.all([store.load(), lookups.loadEntities()]);
    await settled();
    expect(ids()).toEqual([A, LAMP, B]);
    expect(tabs.isWaiting).toBe(false);
    expect(texts()).toEqual([]);
  });

  it("the first start: one empty tab, nothing written, no word", async () => {
    const { ids, studio } = reload();
    await settled();
    expect(ids()).toEqual([null]);
    expect(localStorage.getItem(storageKey)).toBeNull();
    expect(texts()).toEqual([]);

    studio.selectEntry(A);
    await settled();
    expect(kept()).toEqual({ v: 1, ids: [A], active: 0 });
  });

  it("not readable: an empty tab, said once, and the value is replaced", async () => {
    localStorage.setItem(storageKey, "{oh");
    expect(reload().ids()).toEqual([null]);
    expect(texts()).toEqual(["Deine offenen Tabs konnten nicht wiederhergestellt werden."]);
    await settled();
    expect(kept()).toEqual({ v: 1, ids: [null], active: 0 });

    reload();
    expect(texts()).toEqual([]);
  });

  it("an entry that is gone: its tab closes with a word, the others keep their order", async () => {
    keep(A, "automation.deleted", B, "light.deleted");
    vi.mocked(fetchEntries).mockResolvedValue(entries(A, B));
    const { ids, studio, store, lookups } = reload();

    await store.load();
    await settled();
    // The entities may still have them: only both lists together tell
    expect(ids()).toHaveLength(4);

    await lookups.loadEntities();
    await settled();
    expect(ids()).toEqual([A, B]);
    expect(studio.selectedEntityId).toBe(B);
    expect(texts()).toEqual(["2 Tabs sind zu, weil ihre Einträge nicht mehr da sind."]);
    await settled();
    expect(kept()).toEqual({ v: 1, ids: [A, B], active: 1 });
  });

  /** Reloads the page while HA has these lists, until the tabs are checked. */
  async function reloadWith(lists: { entries: [string, string][]; plain?: [string, string][] }) {
    vi.mocked(fetchEntries).mockResolvedValue(rows<Entry>(...lists.entries));
    vi.mocked(fetchEntities).mockResolvedValue(rows<EntityOption>(...(lists.plain ?? [])));
    const page = reload();
    await Promise.all([page.store.load(), page.lookups.loadEntities()]);
    await settled();
    await settled();
    return page;
  }

  it("renamed in HA while the page was closed: the tab goes on with the new ID (owner 22.12.)", async () => {
    const [NEW, NEW_LAMP] = ["automation.new", "light.new"];
    keepRows(["lamp", LAMP], ["one", A], ["two", B]);
    const { ids, studio } = await reloadWith({
      entries: [["one", A], ["two", NEW]], // prettier-ignore
      plain: [["lamp", NEW_LAMP]],
    });

    expect(ids()).toEqual([NEW_LAMP, A, NEW]);
    expect(studio.selectedEntityId).toBe(NEW);
    expect(texts()).toEqual(["„LAMP“, „TWO“ haben in Home Assistant neue Entity-IDs."]);
    expect(JSON.parse(localStorage.getItem(storageKey) ?? "")).toEqual({
      v: 1,
      ids: [NEW_LAMP, A, NEW],
      registryIds: ["lamp", "one", "two"],
      active: 2,
    });
  });

  it.each<[string, [string, string][], string[], string[]]>([
    [
      "handed on",
      [["one", "automation.old"], ["two", A]], // prettier-ignore
      ["automation.old", A],
      ["„ONE“, „TWO“ haben in Home Assistant neue Entity-IDs."],
    ],
    [
      "swapped",
      [["one", B], ["two", A]], // prettier-ignore
      [B, A],
      ["„ONE“, „TWO“ haben in Home Assistant neue Entity-IDs."],
    ],
    [
      "given to a new entry",
      [["one", "automation.old"], ["two", B], ["new", A]], // prettier-ignore
      ["automation.old", B],
      ["„ONE“ hat in Home Assistant eine neue Entity-ID: „automation.old“."],
    ],
    ["deleted, and the ID is a new entry's", [["new", A], ["two", B]], [B], [ONE_GONE]], // prettier-ignore
  ])("the ID %s while the page was closed: each tab its own entry", async (_, now, tabs, said) => {
    keepRows(["one", A], ["two", B]);
    const { ids, studio } = await reloadWith({ entries: now });

    expect(ids()).toEqual(tabs);
    expect(studio.selectedEntityId).toBe(tabs.at(-1));
    expect(texts()).toEqual(said);
  });

  it("kept without HA's own ID (YAML, an older HomeAce): the entity ID tells", async () => {
    keepRows([null, A], [null, "automation.renamed_meanwhile"]);
    const { ids } = await reloadWith({ entries: [["one", A], ["two", B]] }); // prettier-ignore

    expect(ids()).toEqual([A]);
    expect(texts()).toEqual([ONE_GONE]);
  });

  it("an entry under the ID of a kept one is not that one: the tab waits for both lists", async () => {
    keepRows(["one", A]);
    vi.mocked(fetchEntries).mockResolvedValue(rows<Entry>(["new", A]));
    vi.mocked(fetchEntities).mockResolvedValue(rows<EntityOption>(["one", LAMP]));
    const { tabs, ids, store, lookups } = reload();
    await store.load();
    await settled();
    expect(tabs.isWaitingFor(A)).toBe(true);
    expect(ids()).toEqual([A]);

    await lookups.loadEntities();
    await settled();
    expect(ids()).toEqual([LAMP]);
  });

  it("one left empty tab when all are gone", async () => {
    keep("automation.deleted");
    vi.mocked(fetchEntries).mockResolvedValue(entries(A));
    const { ids, studio, store, lookups } = reload();
    await Promise.all([store.load(), lookups.loadEntities()]);
    await settled();
    expect(ids()).toEqual([null]);
    expect(studio.selectedEntityId).toBeNull();
    expect(texts()).toEqual([ONE_GONE]);
  });

  it("a failed list closes nothing, and nothing is written before the first check (U38)", async () => {
    keep(A, B);
    const before = localStorage.getItem(storageKey);
    vi.mocked(fetchEntries).mockRejectedValueOnce(new Error("away"));
    const { tabs, ids, store, lookups } = reload();
    await Promise.all([store.load(), lookups.loadEntities()]);
    await settled();
    expect(ids()).toEqual([A, B]);

    tabs.activate(tabs.tabs[0]?.key ?? -1);
    tabs.add();
    await settled();
    expect(localStorage.getItem(storageKey)).toBe(before);

    vi.mocked(fetchEntries).mockResolvedValue(entries(A, B));
    await store.refresh();
    await settled();
    await settled();
    expect(kept()).toEqual({ v: 1, ids: [A, B, null], active: 2 });
  });

  it("the entities failed: a tab with one waits, entries do not", async () => {
    keep(A, LAMP);
    vi.mocked(fetchEntries).mockResolvedValue(entries(A));
    vi.mocked(fetchEntities).mockRejectedValueOnce(new Error("away"));
    const { tabs, ids, store, lookups } = reload();
    await Promise.all([store.load(), lookups.loadEntities()]);
    await settled();
    expect(ids()).toEqual([A, LAMP]);
    expect([tabs.isWaitingFor(A), tabs.isWaitingFor(LAMP)]).toEqual([false, true]);
  });

  it("another window's tabs never change this one's (U39)", async () => {
    keep(A);
    vi.mocked(fetchEntries).mockResolvedValue(entries(A, B));
    const { ids, store, studio } = reload();
    await store.load();
    await settled();

    const newValue = JSON.stringify({ v: 1, ids: [B, LAMP], active: 0 });
    localStorage.setItem(storageKey, newValue);
    window.dispatchEvent(
      new StorageEvent("storage", { key: storageKey, newValue, storageArea: localStorage }),
    );
    await settled();
    expect(ids()).toEqual([A]);

    studio.selectEntry(B);
    await settled();
    expect(kept()).toEqual({ v: 1, ids: [B], active: 0 });
  });

  it("a plain entity with a new ID: the tab that moves right after its list is kept", async () => {
    keepRows(["f1", LAMP]);
    vi.mocked(fetchEntries).mockResolvedValue(rows());
    vi.mocked(fetchEntities).mockResolvedValue(rows(["f1", LAMP]));
    const { tabs, store, lookups } = reload();
    await Promise.all([store.load(), lookups.loadEntities()]);
    await settled();

    // The list and then the tab, one after the other in the same tick (`useGoneEntries`)
    const scope = effectScope();
    scope.run(() =>
      watch(
        () => lookups.entities,
        () => tabs.move([{ from: LAMP, to: "light.new_id" }]),
      ),
    );
    vi.mocked(fetchEntities).mockResolvedValue(rows(["f1", "light.new_id"]));
    await lookups.loadEntities(true);
    await settled();
    scope.stop();

    expect(JSON.parse(localStorage.getItem(storageKey) ?? "null")).toMatchObject({
      ids: ["light.new_id"],
      registryIds: ["f1"],
    });
  });

  it("a new entity ID is kept (U20)", async () => {
    keep(A, B);
    vi.mocked(fetchEntries).mockResolvedValue(entries(A, B));
    const { tabs, store } = reload();
    await store.load();
    await settled();
    tabs.move([{ from: A, to: "automation.new" }]);
    await settled();
    expect(kept()).toEqual({ v: 1, ids: ["automation.new", B], active: 1 });
  });
});

describe("the page reloads while HA is starting (0.18)", () => {
  let scope: EffectScope;
  beforeEach(() => {
    vi.useFakeTimers();
    scope = effectScope();
  });
  afterEach(() => {
    scope.stop();
    vi.useRealTimers();
  });

  it("a tab whose YAML automation is not loaded yet waits, until HA has started", async () => {
    keep(A, YAML);
    vi.mocked(fetchEntries).mockResolvedValue(starting(entries(A)));
    vi.mocked(fetchEntities).mockResolvedValue(starting(entities()));
    const { tabs, ids, store, lookups } = reload();
    scope.run(useListRetry);
    await Promise.all([store.load(), lookups.loadEntities()]);
    await vi.advanceTimersByTimeAsync(FIRST_RETRY_MS);
    expect(fetchEntries).toHaveBeenCalledTimes(2);
    expect(ids()).toEqual([A, YAML]);
    expect(tabs.isWaitingFor(YAML)).toBe(true);

    vi.mocked(fetchEntries).mockResolvedValue(entries(A, YAML));
    vi.mocked(fetchEntities).mockResolvedValue(entities(LAMP));
    await vi.advanceTimersByTimeAsync(LAST_RETRY_MS);
    expect(ids()).toEqual([A, YAML]);
    expect(tabs.isWaiting).toBe(false);
    expect(texts()).toEqual([]);

    // Everything is there: no more looks
    vi.mocked(fetchEntries).mockClear();
    await vi.advanceTimersByTimeAsync(5 * LAST_RETRY_MS);
    expect(fetchEntries).not.toHaveBeenCalled();
  });

  it.each([
    ["nobody answered", new ApiError("NETWORK_ERROR", 0), 2],
    ["too large, the next one is too", new ApiError("HA_ANSWER_TOO_LARGE", 502), 1],
  ])("a list read again fails (%s)", async (_why, error, reads) => {
    vi.mocked(fetchEntries).mockResolvedValue(rows(["f1", A]));
    vi.mocked(fetchEntities).mockResolvedValue(rows(["f2", LAMP]));
    const { store, lookups } = reload();
    scope.run(useListRetry);
    await Promise.all([store.load(), lookups.loadEntities()]);

    // A live message came, but its lists did not: no other one may follow for hours
    vi.mocked(fetchEntries).mockReset().mockRejectedValueOnce(error);
    vi.mocked(fetchEntities).mockReset().mockRejectedValueOnce(error);
    vi.mocked(fetchEntries).mockResolvedValue(rows(["f1", B]));
    vi.mocked(fetchEntities).mockResolvedValue(rows(["f2", "light.new_id"]));
    await Promise.all([store.refresh(), lookups.loadEntities(true)]);
    expect(store.entries.map(({ entityId }) => entityId)).toEqual([A]);

    await vi.advanceTimersByTimeAsync(5 * LAST_RETRY_MS);
    expect(fetchEntries).toHaveBeenCalledTimes(reads);
    expect(fetchEntities).toHaveBeenCalledTimes(reads);
    expect(store.entries.map(({ entityId }) => entityId)).toEqual([reads > 1 ? B : A]);
  });

  it.each(["HA_ANSWER_TOO_LARGE", "HA_ANSWER_TOO_LARGE_GENERAL"])(
    "a list too large to read is not asked for again while a tab waits (%s)",
    async (messageId) => {
      keep(A, LAMP);
      const error = new ApiError(messageId, 502);
      vi.mocked(fetchEntries).mockReset().mockResolvedValue(entries(A));
      vi.mocked(fetchEntities).mockReset().mockRejectedValue(error);
      const { tabs, store, lookups } = reload();
      scope.run(useListRetry);
      await Promise.all([store.load(), lookups.loadEntities()]);
      await vi.advanceTimersByTimeAsync(10 * LAST_RETRY_MS);
      expect(tabs.isWaitingFor(LAMP)).toBe(true);
      expect(fetchEntities).toHaveBeenCalledTimes(1);

      // A live message reads it all the same, and it is small enough by now
      vi.mocked(fetchEntities).mockResolvedValue(entities(LAMP));
      await lookups.loadEntities(true);
      await vi.advanceTimersByTimeAsync(0);
      expect(tabs.isWaiting).toBe(false);
    },
  );

  it("only the list that is too large is left out, the other one is asked for again", async () => {
    keep(A, LAMP);
    const tooLarge = new ApiError("HA_ANSWER_TOO_LARGE", 502);
    vi.mocked(fetchEntries).mockReset().mockRejectedValue(tooLarge);
    vi.mocked(fetchEntities)
      .mockReset()
      .mockRejectedValueOnce(new ApiError("NETWORK_ERROR", 0))
      .mockResolvedValue(entities(LAMP));
    const { store, lookups } = reload();
    scope.run(useListRetry);
    await Promise.all([store.load(), lookups.loadEntities()]);
    expect(store.hasLoadError).toBe(true);
    await vi.advanceTimersByTimeAsync(10 * LAST_RETRY_MS);
    expect(fetchEntries).toHaveBeenCalledTimes(1);
    expect(fetchEntities).toHaveBeenCalledTimes(2);
  });

  it("a first list that takes its time is not overtaken by the next look (counter-review 292)", async () => {
    keep(A);
    let answer!: (list: HaList<Entry>) => void;
    vi.mocked(fetchEntries).mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    const { tabs, store } = reload();
    scope.run(useListRetry);
    void store.load();
    await vi.advanceTimersByTimeAsync(FIRST_RETRY_MS);
    expect(fetchEntries).toHaveBeenCalledTimes(1);

    answer(entries(A));
    await vi.advanceTimersByTimeAsync(0);
    expect(tabs.isWaiting).toBe(false);
  });

  it("HA hangs in its start: the looks get rare, the tabs stay usable", async () => {
    keep(A, YAML);
    vi.mocked(fetchEntries).mockImplementation(async () => starting(entries(A)));
    vi.mocked(fetchEntities).mockImplementation(async () => starting(entities()));
    const { tabs, studio, ids, store } = reload();
    scope.run(useListRetry);
    await store.load();
    await vi.advanceTimersByTimeAsync(60 * LAST_RETRY_MS);
    expect(vi.mocked(fetchEntries).mock.calls.length).toBeLessThan(70);

    tabs.close(tabs.active.key);
    expect(ids()).toEqual([A]);
    studio.selectEntry(B);
    expect(ids()).toEqual([B]);
  });

  it("one known before stays as unavailable, also with a HomeAce that just started", async () => {
    vi.mocked(fetchEntries).mockResolvedValueOnce(entries(A, YAML));
    const { store } = reload();
    await store.load();
    vi.mocked(fetchEntries).mockResolvedValueOnce(starting(entries(B)));
    await store.refresh();
    expect(store.entries.map(({ entityId, state }) => [entityId, state])).toEqual([
      [B, undefined],
      [YAML, "unavailable"],
    ]);

    vi.mocked(fetchEntries).mockResolvedValueOnce(entries(B));
    await store.refresh();
    expect(store.entries.map(({ entityId }) => entityId)).toEqual([B]);
  });
});
