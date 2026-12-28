// @vitest-environment jsdom
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope, nextTick, type EffectScope } from "vue";

import { FIRST_RETRY_MS, LAST_RETRY_MS, useListRetry } from "@/composables/studio/useListRetry";
import { PREFERENCES } from "@/constants/preferences";
import type { HaList } from "@/services/api";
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
const starting = <T>(list: HaList<T>): HaList<T> => Object.assign(list, { isHaStarting: true });

const keep = (...ids: (string | null)[]) =>
  localStorage.setItem(storageKey, JSON.stringify({ v: 1, ids, active: ids.length - 1 }));
const kept = () => JSON.parse(localStorage.getItem(storageKey) ?? "null");
const texts = () => useToastStore().toasts.map(({ text }) => text);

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
    await nextTick();
    expect(ids()).toEqual([A, LAMP, B]);
    expect(tabs.isWaiting).toBe(false);
    expect(texts()).toEqual([]);
  });

  it("the first start: one empty tab, nothing written, no word", async () => {
    const { ids, studio } = reload();
    await nextTick();
    expect(ids()).toEqual([null]);
    expect(localStorage.getItem(storageKey)).toBeNull();
    expect(texts()).toEqual([]);

    studio.selectEntry(A);
    await nextTick();
    expect(kept()).toEqual({ v: 1, ids: [A], active: 0 });
  });

  it("not readable: an empty tab, said once, and the value is replaced", async () => {
    localStorage.setItem(storageKey, "{oh");
    expect(reload().ids()).toEqual([null]);
    expect(texts()).toEqual(["Deine offenen Tabs konnten nicht wiederhergestellt werden."]);
    await nextTick();
    expect(kept()).toEqual({ v: 1, ids: [null], active: 0 });

    reload();
    expect(texts()).toEqual([]);
  });

  it("an entry that is gone: its tab closes with a word, the others keep their order", async () => {
    keep(A, "automation.deleted", B, "light.deleted");
    vi.mocked(fetchEntries).mockResolvedValue(entries(A, B));
    const { ids, studio, store, lookups } = reload();

    await store.load();
    await nextTick();
    // The entities may still have them: only both lists together tell
    expect(ids()).toHaveLength(4);

    await lookups.loadEntities();
    await nextTick();
    expect(ids()).toEqual([A, B]);
    expect(studio.selectedEntityId).toBe(B);
    expect(texts()).toEqual(["2 Tabs sind zu, weil ihre Einträge nicht mehr da sind."]);
    await nextTick();
    expect(kept()).toEqual({ v: 1, ids: [A, B], active: 1 });
  });

  it("renamed in HA while the page was closed: the tab goes on with the new ID (owner 22.12.)", async () => {
    const [NEW, NEW_LAMP] = ["automation.new", "light.new"];
    const renamed = [
      { from: B, to: NEW },
      { from: LAMP, to: NEW_LAMP },
    ];
    keep(LAMP, A, B);
    vi.mocked(fetchEntries).mockResolvedValue(Object.assign(entries(A, NEW), { renamed }));
    vi.mocked(fetchEntities).mockResolvedValue(Object.assign(entities(NEW_LAMP), { renamed }));
    const { ids, studio, store, lookups } = reload();
    await Promise.all([store.load(), lookups.loadEntities()]);
    await nextTick();

    expect(ids()).toEqual([NEW_LAMP, A, NEW]);
    expect(studio.selectedEntityId).toBe(NEW);
    expect(texts()).toEqual([
      "„light.new“, „automation.new“ haben in Home Assistant neue Entity-IDs.",
    ]);
    await nextTick();
    expect(kept()).toEqual({ v: 1, ids: [NEW_LAMP, A, NEW], active: 2 });
  });

  it("one left empty tab when all are gone", async () => {
    keep("automation.deleted");
    vi.mocked(fetchEntries).mockResolvedValue(entries(A));
    const { ids, studio, store, lookups } = reload();
    await Promise.all([store.load(), lookups.loadEntities()]);
    await nextTick();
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
    await nextTick();
    expect(ids()).toEqual([A, B]);

    tabs.activate(tabs.tabs[0]?.key ?? -1);
    tabs.add();
    await nextTick();
    expect(localStorage.getItem(storageKey)).toBe(before);

    vi.mocked(fetchEntries).mockResolvedValue(entries(A, B));
    await store.refresh();
    await nextTick();
    await nextTick();
    expect(kept()).toEqual({ v: 1, ids: [A, B, null], active: 2 });
  });

  it("the entities failed: a tab with one waits, entries do not", async () => {
    keep(A, LAMP);
    vi.mocked(fetchEntries).mockResolvedValue(entries(A));
    vi.mocked(fetchEntities).mockRejectedValueOnce(new Error("away"));
    const { tabs, ids, store, lookups } = reload();
    await Promise.all([store.load(), lookups.loadEntities()]);
    await nextTick();
    expect(ids()).toEqual([A, LAMP]);
    expect([tabs.isWaitingFor(A), tabs.isWaitingFor(LAMP)]).toEqual([false, true]);
  });

  it("another window's tabs never change this one's (U39)", async () => {
    keep(A);
    vi.mocked(fetchEntries).mockResolvedValue(entries(A, B));
    const { ids, store, studio } = reload();
    await store.load();
    await nextTick();

    const newValue = JSON.stringify({ v: 1, ids: [B, LAMP], active: 0 });
    localStorage.setItem(storageKey, newValue);
    window.dispatchEvent(
      new StorageEvent("storage", { key: storageKey, newValue, storageArea: localStorage }),
    );
    await nextTick();
    expect(ids()).toEqual([A]);

    studio.selectEntry(B);
    await nextTick();
    expect(kept()).toEqual({ v: 1, ids: [B], active: 0 });
  });

  it("a new entity ID is kept (U20)", async () => {
    keep(A, B);
    vi.mocked(fetchEntries).mockResolvedValue(entries(A, B));
    const { tabs, store } = reload();
    await store.load();
    await nextTick();
    tabs.move({ from: A, to: "automation.new" });
    await nextTick();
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
