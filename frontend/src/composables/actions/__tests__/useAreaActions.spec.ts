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
