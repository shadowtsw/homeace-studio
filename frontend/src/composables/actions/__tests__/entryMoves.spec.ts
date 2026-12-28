// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, ref } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { moveEntityToFolder } from "@/services/editorService";
import { useEntriesStore } from "@/stores/entriesStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useMoveProgressStore } from "@/stores/moveProgressStore";
import { useStudioStore } from "@/stores/studioStore";
import { useToastStore } from "@/stores/toastStore";
import type { EntityOption } from "@/types/editor";
import type { Entry } from "@/types/entry";

import { useEntryMoves } from "../useCategoryActions/entryMoves";

vi.mock("@/services/editorService", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/editorService")>();

  return {
    ...actual,
    moveEntityToFolder: vi.fn<typeof moveEntityToFolder>(),
  };
});

const moveEntityMock = vi.mocked(moveEntityToFolder);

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
    const moveEntries = vi.spyOn(store, "moveEntries").mockImplementation(({ refs, onStep }) => {
      for (const _ of refs) {
        onStep?.();
        seen.push(progress.progressFor("Haus")?.done);
      }
      return Promise.resolve({ failed: [] });
    });

    await moves.moveEntries({ entityIds: list.map((item) => item.entityId), categoryPath: "Haus" });

    expect(moveEntries).toHaveBeenCalledWith(
      expect.objectContaining({
        refs: [{ entityId: "automation.a" }, { entityId: "automation.b" }],
      }),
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

describe("entryMoves: „Rückgängig“ after a move (0.17.0, Demo-Fund 4)", () => {
  it("one entry: back into the folder it came from", async () => {
    const { moves, store, toasts } = setUp([entry("automation.licht", "Haus")]);
    vi.spyOn(store, "moveEntry").mockResolvedValue();
    const moveEntries = vi.spyOn(store, "moveEntries").mockResolvedValue({ failed: [] });

    await moves.moveEntry({ entityId: "automation.licht", categoryPath: "Haus/Keller" });
    const message = toasts.toasts[0];
    expect(message?.text).toBe("„automation.licht“ nach Haus/Keller verschoben");

    message?.undo?.();
    await flushPromises();

    expect(moveEntries).toHaveBeenCalledWith(
      expect.objectContaining({ refs: [{ entityId: "automation.licht" }], categoryPath: "Haus" }),
    );
    expect(texts()).toContain("Rückgängig gemacht");
  });

  it("onto „Ohne Kategorie“ and back", async () => {
    const { moves, store, toasts } = setUp([entry("script.a", "Haus")]);
    vi.spyOn(store, "moveEntry").mockResolvedValue();
    const moveEntries = vi.spyOn(store, "moveEntries").mockResolvedValue({ failed: [] });

    await moves.moveEntry({ entityId: "script.a", categoryPath: null });
    toasts.toasts[0]?.undo?.();
    await flushPromises();

    expect(moveEntries).toHaveBeenCalledWith(
      expect.objectContaining({ refs: [{ entityId: "script.a" }], categoryPath: "Haus" }),
    );
  });

  it("several from different folders: each one back to its own, the failed one not at all", async () => {
    const list = [
      entry("automation.a", "Haus"),
      entry("automation.b"),
      entry("automation.c", "Garten"),
      entry("automation.d", "Haus"),
    ];
    const { moves, store, toasts } = setUp(list);
    const moveEntries = vi
      .spyOn(store, "moveEntries")
      .mockResolvedValueOnce({ failed: [{ entityId: "automation.c", error: new Error("weg") }] })
      .mockResolvedValue({ failed: [] });

    await moves.moveEntries({ entityIds: list.map((item) => item.entityId), categoryPath: "Büro" });
    moveEntries.mockClear();
    toasts.toasts.find((toast) => toast.undo)?.undo?.();
    await flushPromises();

    const sent = moveEntries.mock.calls.map(([call]) => [
      call.refs.map(({ entityId }) => entityId),
      call.categoryPath,
    ]);
    expect(sent).toEqual([
      [["automation.a", "automation.d"], "Haus"],
      [["automation.b"], null],
    ]);
  });

  it("an undo that fails says so with the reason", async () => {
    const { moves, store, toasts } = setUp([entry("automation.licht", "Haus")]);
    vi.spyOn(store, "moveEntry").mockResolvedValue();
    vi.spyOn(store, "moveEntries").mockResolvedValue({
      failed: [{ entityId: "automation.licht", error: new Error("weg") }],
    });

    await moves.moveEntry({ entityId: "automation.licht", categoryPath: null });
    toasts.toasts[0]?.undo?.();
    await flushPromises();

    const error = toasts.toasts.find((toast) => toast.tone === "error");
    expect(error?.text).toMatch(/^Ein Eintrag ließ sich nicht verschieben: /);
  });

  it("a plain entity: back into its folder, then read again", async () => {
    const { moves, toasts } = setUp([]);
    const lookups = useLookupsStore();
    lookups.entities = [
      { entityId: "light.a", name: "A", categoryPath: "Licht", isInRegistry: true },
    ] as unknown as EntityOption[];
    vi.spyOn(lookups, "loadEntities").mockResolvedValue();
    moveEntityMock.mockResolvedValue(undefined as never);

    await moves.moveEntity({ entityId: "light.a", categoryPath: null });
    moveEntityMock.mockClear();
    toasts.toasts.find((toast) => toast.undo)?.undo?.();
    await flushPromises();

    expect(moveEntityMock).toHaveBeenCalledExactlyOnceWith({
      entityId: "light.a",
      categoryPath: "Licht",
    });
    expect(texts()).toContain("Rückgängig gemacht");
  });
});

describe("entryMoves: a disabled entity into a folder (0.17.0, Fund 8)", () => {
  it("is found among the disabled ones and moves, with „Rückgängig“", async () => {
    const { moves, toasts } = setUp([]);
    const lookups = useLookupsStore();
    lookups.entities = [];
    lookups.disabledEntities = [
      {
        entityId: "sensor.alt",
        name: "Alt",
        categoryPath: null,
        isInRegistry: true,
        isDisabled: true,
      },
    ] as unknown as EntityOption[];
    vi.spyOn(lookups, "loadEntities").mockResolvedValue();
    moveEntityMock.mockReset();
    moveEntityMock.mockResolvedValue(undefined as never);

    await moves.moveEntity({ entityId: "sensor.alt", categoryPath: "Keller" });

    expect(moveEntityMock).toHaveBeenCalledExactlyOnceWith({
      entityId: "sensor.alt",
      categoryPath: "Keller",
    });
    expect(toasts.toasts.some((toast) => toast.undo)).toBe(true);
  });
});
