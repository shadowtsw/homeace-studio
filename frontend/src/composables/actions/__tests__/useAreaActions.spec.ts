// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { useEntriesStore } from "@/stores/entriesStore";
import { useEntryAreasStore } from "@/stores/entryAreasStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { MOVE_KIND, useMoveProgressStore } from "@/stores/moveProgressStore";
import { useToastStore } from "@/stores/toastStore";
import type { Area, Entry } from "@/types/entry";

import { useAreaActions } from "../useAreaActions";

function entry(entityId: string, areaId: string | null): Entry {
  return {
    entityId,
    name: entityId,
    area: areaId ? { areaId, name: areaId } : null,
  } as unknown as Entry;
}

function setUp(entries: Entry[]) {
  let actions!: ReturnType<typeof useAreaActions>;
  mount(
    defineComponent({
      setup() {
        actions = useAreaActions();
        return () => null;
      },
    }),
    { global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] } },
  );
  const store = useEntriesStore();
  store.entries = entries;
  const updateEntry = vi.spyOn(store, "updateEntry").mockResolvedValue(undefined as never);
  useLookupsStore().areas = [{ areaId: "buero", name: "Büro" }] as unknown as Area[];
  vi.spyOn(useEntryAreasStore(), "load").mockResolvedValue();

  return { actions, updateEntry, toasts: useToastStore() };
}

beforeEach(() => setActivePinia(createPinia()));

describe("useAreaActions: „Rückgängig“ after giving an area (0.17.0, Demo-Fund 4)", () => {
  it("every entry gets its own area of before again, or none", async () => {
    const { actions, updateEntry, toasts } = setUp([
      entry("automation.a", "kueche"),
      entry("automation.b", null),
    ]);

    await actions.setOwnArea({ entityIds: ["automation.a", "automation.b"], areaId: "buero" });
    const message = toasts.toasts[0];
    expect(message?.undo).toBeTypeOf("function");
    updateEntry.mockClear();

    message?.undo?.();
    await flushPromises();

    expect(updateEntry.mock.calls.map(([call]) => call)).toEqual([
      { entityId: "automation.a", changes: { areaId: "kueche" } },
      { entityId: "automation.b", changes: { areaId: null } },
    ]);
    expect(toasts.toasts.map((toast) => toast.text)).toContain("Rückgängig gemacht");
  });

  it("only the ones that got the area go back", async () => {
    const { actions, updateEntry, toasts } = setUp([
      entry("automation.a", "kueche"),
      entry("automation.b", "garten"),
    ]);
    updateEntry.mockResolvedValueOnce(undefined as never).mockRejectedValueOnce(new Error("weg"));

    await actions.setOwnArea({ entityIds: ["automation.a", "automation.b"], areaId: "buero" });
    updateEntry.mockReset();
    updateEntry.mockResolvedValue(undefined as never);
    toasts.toasts.find((toast) => toast.undo)?.undo?.();
    await flushPromises();

    expect(updateEntry).toHaveBeenCalledExactlyOnceWith({
      entityId: "automation.a",
      changes: { areaId: "kueche" },
    });
  });
});

describe("useAreaActions: a partial failure says how many (0.17.1, review finding 5)", () => {
  const some = () => ["a", "b", "c"].map((name) => entry(`automation.${name}`, "kueche"));
  const errorsOf = (toasts: ReturnType<typeof useToastStore>) =>
    toasts.toasts.filter((toast) => toast.tone === "error").map((toast) => toast.text);

  it("names the number and the first reason beside what worked, like folders do", async () => {
    const { actions, updateEntry, toasts } = setUp(some());
    updateEntry
      .mockResolvedValueOnce(undefined as never)
      .mockRejectedValueOnce(new Error("weg"))
      .mockRejectedValueOnce(new Error("auch weg"));

    await actions.setOwnArea({ entityIds: some().map((item) => item.entityId), areaId: "buero" });

    expect(toasts.toasts[0]?.text).toBe("Ein Eintrag liegt jetzt in Büro");
    expect(errorsOf(toasts)).toEqual([
      "2 Einträge ließen sich nicht verschieben: Das hat nicht geklappt. Bitte noch einmal versuchen.",
    ]);
  });

  it("„Rückgängig“ names how many stayed, like folders do", async () => {
    const { actions, updateEntry, toasts } = setUp(some());
    await actions.setOwnArea({ entityIds: some().map((item) => item.entityId), areaId: "buero" });
    updateEntry.mockRejectedValueOnce(new Error("weg")).mockRejectedValueOnce(new Error("weg"));

    toasts.toasts.find((toast) => toast.undo)?.undo?.();
    await flushPromises();

    expect(errorsOf(toasts)).toEqual([
      "2 Einträge ließen sich nicht verschieben: Das hat nicht geklappt. Bitte noch einmal versuchen.",
    ]);
    expect(toasts.toasts.map((toast) => toast.text)).not.toContain("Rückgängig gemacht");
  });
});

describe("useAreaActions: giving areas waits like moving into folders (0.17.1, Fund 48)", () => {
  it("the rows and the area wait until the whole run is done, then everything is free", async () => {
    const { actions, updateEntry } = setUp([
      entry("automation.a", null),
      entry("automation.b", null),
    ]);
    const releases: (() => void)[] = [];
    updateEntry.mockImplementation(
      () => new Promise<never>((resolve) => releases.push(() => resolve(undefined as never))),
    );
    const moves = useMoveProgressStore();

    const running = actions.setOwnArea({
      entityIds: ["automation.a", "automation.b"],
      areaId: "buero",
    });
    await flushPromises();
    // The first is through at the server, the second is not: both rows still wait
    expect(moves.isMoving("automation.a")).toBe(true);
    expect(moves.isMoving("automation.b")).toBe(true);
    expect(moves.kindOf("automation.a")).toBe(MOVE_KIND.area);
    expect(moves.progressFor("buero", MOVE_KIND.area)).toEqual({ done: 0, total: 2 });
    // It is no move into a folder of the same name
    expect(moves.progressFor("buero")).toBeNull();
    expect(moves.isBusy).toBe(true);

    releases.shift()?.();
    await flushPromises();
    expect(moves.progressFor("buero", MOVE_KIND.area)).toEqual({ done: 1, total: 2 });
    expect(moves.isMoving("automation.a")).toBe(true);

    releases.shift()?.();
    await running;
    expect(moves.isBusy).toBe(false);
    expect(moves.isMoving("automation.a")).toBe(false);
  });

  it("a mixed selection counts only what changed and names the rest", async () => {
    const { actions, updateEntry, toasts } = setUp([
      entry("automation.a", "buero"),
      entry("automation.b", null),
      entry("automation.c", "kueche"),
    ]);

    await actions.setOwnArea({
      entityIds: ["automation.a", "automation.b", "automation.c"],
      areaId: "buero",
    });

    expect(updateEntry.mock.calls.map(([call]) => call.entityId)).toEqual([
      "automation.b",
      "automation.c",
    ]);
    expect(toasts.toasts[0]?.text).toBe("2 Einträge liegen jetzt in Büro · 1 lag schon dort");
  });

  it("only derived there is no reason to refuse: an entry without an own area gets it", async () => {
    const { actions, updateEntry } = setUp([entry("automation.a", null)]);

    await actions.setOwnArea({ entityIds: ["automation.a"], areaId: "buero" });

    expect(updateEntry).toHaveBeenCalledExactlyOnceWith({
      entityId: "automation.a",
      changes: { areaId: "buero" },
    });
  });

  it("nothing to change: said, nothing is sent", async () => {
    const { actions, updateEntry, toasts } = setUp([
      entry("automation.a", "buero"),
      entry("automation.b", "buero"),
    ]);

    await actions.setOwnArea({ entityIds: ["automation.a"], areaId: "buero" });
    await actions.setOwnArea({ entityIds: ["automation.a", "automation.b"], areaId: "buero" });

    expect(updateEntry).not.toHaveBeenCalled();
    expect(toasts.toasts.map((toast) => toast.text)).toEqual([
      "„automation.a“ liegt schon in Büro",
      "Alle 2 liegen schon in Büro",
    ]);
  });

  it("taking the area away from entries that have none: said", async () => {
    const { actions, updateEntry, toasts } = setUp([
      entry("automation.a", null),
      entry("automation.b", null),
    ]);

    await actions.setOwnArea({ entityIds: ["automation.a", "automation.b"], areaId: null });

    expect(updateEntry).not.toHaveBeenCalled();
    expect(toasts.toasts[0]?.text).toBe("Keiner der 2 hat einen eigenen Bereich");
  });

  it('"Rückgängig" waits the same way and frees the rows afterwards', async () => {
    const { actions, toasts } = setUp([entry("automation.a", "kueche")]);
    await actions.setOwnArea({ entityIds: ["automation.a"], areaId: "buero" });
    const moves = useMoveProgressStore();

    toasts.toasts.find((toast) => toast.undo)?.undo?.();
    expect(moves.progressFor("kueche", MOVE_KIND.area)).toEqual({ done: 0, total: 1 });
    await flushPromises();

    expect(moves.isBusy).toBe(false);
  });
});
