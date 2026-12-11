// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, ref } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { useEntriesStore } from "@/stores/entriesStore";
import { useMoveProgressStore } from "@/stores/moveProgressStore";
import { useStudioStore } from "@/stores/studioStore";
import { useToastStore } from "@/stores/toastStore";
import type { Entry } from "@/types/entry";

import { useEntryMoves } from "../useCategoryActions/entryMoves";

function entry(entityId: string, categoryPath: string | null = null): Entry {
  return { entityId, name: entityId, categoryPath } as unknown as Entry;
}

function setUp(entries: Entry[]) {
  let moves!: ReturnType<typeof useEntryMoves>;
  const showError = vi.fn<(error: unknown) => void>();
  mount(
    defineComponent({
      setup() {
        moves = useEntryMoves({ isBusy: ref(false), showError });
        return () => null;
      },
    }),
    { global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] } },
  );
  const store = useEntriesStore();
  store.entries = entries;
  const studio = useStudioStore();
  studio.setChecked({ entityIds: entries.map((item) => item.entityId), isChecked: true });

  return { moves, store, studio, showError, toasts: useToastStore() };
}

const texts = () => useToastStore().toasts.map((toast) => toast.text);

beforeEach(() => setActivePinia(createPinia()));

describe("entryMoves: what lies there already is said (0.17.0, F5/F5b)", () => {
  it("one entry dropped on its own folder: a hint, nothing sent", async () => {
    const { moves, store } = setUp([entry("automation.licht", "Haus")]);
    const moveEntry = vi.spyOn(store, "moveEntry");

    await moves.moveEntry({ entityId: "automation.licht", categoryPath: "Haus" });

    expect(moveEntry).not.toHaveBeenCalled();
    expect(texts()).toEqual(["„automation.licht“ liegt schon in Haus"]);
  });

  it("several: counts only what moved, names the rest, the folder counts along", async () => {
    const list = [entry("automation.a"), entry("automation.b"), entry("automation.c", "Haus")];
    const { moves, store, studio } = setUp(list);
    const progress = useMoveProgressStore();
    const seen: (number | undefined)[] = [];
    const moveEntries = vi
      .spyOn(store, "moveEntries")
      .mockImplementation(({ entityIds, onStep }) => {
        for (const _ of entityIds) {
          onStep?.();
          seen.push(progress.progressFor("Haus")?.done);
        }
        return Promise.resolve({ failed: [] });
      });

    await moves.moveEntries({ entityIds: list.map((item) => item.entityId), categoryPath: "Haus" });

    expect(moveEntries).toHaveBeenCalledWith(
      expect.objectContaining({ entityIds: ["automation.a", "automation.b"] }),
    );
    expect(seen).toEqual([1, 2]);
    expect(progress.isBusy).toBe(false);
    expect(texts()).toEqual(["2 Einträge nach Haus verschoben · 1 lag schon dort"]);
    expect(studio.checkedIds.size).toBe(0);
  });

  it("the ones that failed are named with the reason and stay ticked", async () => {
    const list = [entry("automation.a"), entry("automation.b")];
    const { moves, store, studio, toasts } = setUp(list);
    vi.spyOn(store, "moveEntries").mockResolvedValue({
      failed: [{ entityId: "automation.b", error: new Error("weg") }],
    });

    await moves.moveEntries({ entityIds: ["automation.a", "automation.b"], categoryPath: "Haus" });

    expect([...studio.checkedIds]).toEqual(["automation.b"]);
    const error = toasts.toasts.find((toast) => toast.tone === "error");
    expect(error?.text).toMatch(/^Ein Eintrag ließ sich nicht verschieben: /);
  });

  it("all of them there already: said once, nothing sent, unticked", async () => {
    const list = [entry("automation.a", "Haus"), entry("automation.b", "Haus")];
    const { moves, store, studio } = setUp(list);
    const moveEntries = vi.spyOn(store, "moveEntries");

    await moves.moveEntries({ entityIds: ["automation.a", "automation.b"], categoryPath: "Haus" });

    expect(moveEntries).not.toHaveBeenCalled();
    expect(texts()).toHaveLength(1);
    expect(studio.checkedIds.size).toBe(0);
  });
});
