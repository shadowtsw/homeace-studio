// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { useEntriesStore } from "@/stores/entriesStore";
import { useStudioStore } from "@/stores/studioStore";
import { useToastStore } from "@/stores/toastStore";
import type { Entry } from "@/types/entry";

import { useEntryActions } from "../useEntryActions";

vi.mock("@/services/entriesService", async (original) => ({
  ...(await original<typeof import("@/services/entriesService")>()),
  fetchNameInFile: () => Promise.resolve({ status: "same", alias: "Flur Licht", reason: null }),
}));
vi.mock("@/services/blueprintsService", async (original) => ({
  ...(await original<typeof import("@/services/blueprintsService")>()),
  fetchRunning: () => Promise.resolve([]),
}));

const FLUR = "automation.flur_licht";
const BAD = "automation.bad_licht";
const entryOf = (entityId: string, name: string) =>
  ({ entityId, name, kind: "automation", isInRegistry: true }) as Entry;

function setUp() {
  let actions!: ReturnType<typeof useEntryActions>;
  mount(
    defineComponent({
      setup() {
        actions = useEntryActions();
        return () => null;
      },
    }),
    { global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] } },
  );
  const entries = useEntriesStore();
  entries.entries = [entryOf(FLUR, "Flur Licht"), entryOf(BAD, "Bad Licht")];
  return { actions, studio: useStudioStore(), update: vi.spyOn(entries, "updateEntry") };
}

beforeEach(() => setActivePinia(createPinia()));

describe("renaming in the list or the title: the field after a failure (0.17.3, Session 146 point 2)", () => {
  it("stays open with the typed name when HA is away for a moment", async () => {
    const { actions, studio, update } = setUp();
    update.mockRejectedValue(new Error("HA weg"));
    studio.startRename({ entityId: FLUR, place: "list" });

    actions.renameInPlace({ entityId: FLUR, name: "Flur Licht abends" });
    // While HA is asked the field stays, with the typed name, and says it is saving
    expect(studio.renaming).toEqual({
      entityId: FLUR,
      place: "list",
      draft: "Flur Licht abends",
      isSaving: true,
    });
    await flushPromises();

    expect(studio.renaming).toEqual({
      entityId: FLUR,
      place: "list",
      draft: "Flur Licht abends",
      isSaving: false,
    });
    expect(useToastStore().toasts.map((toast) => toast.tone)).toEqual(["error"]);
  });

  it("behaves the same in the title", async () => {
    const { actions, studio, update } = setUp();
    update.mockRejectedValue(new Error("HA weg"));
    studio.startRename({ entityId: FLUR, place: "title" });

    actions.renameInPlace({ entityId: FLUR, name: "Flur Licht abends" });
    await flushPromises();

    expect(studio.renaming).toMatchObject({ place: "title", draft: "Flur Licht abends" });
  });

  it("closes once the rename went through", async () => {
    const { actions, studio, update } = setUp();
    update.mockResolvedValue(null);
    studio.startRename({ entityId: FLUR, place: "list" });

    actions.renameInPlace({ entityId: FLUR, name: "Flur Licht abends" });
    await flushPromises();

    expect(studio.renaming).toBeNull();
  });

  it("leaves a field alone that was opened on another entry meanwhile", async () => {
    const { actions, studio, update } = setUp();
    update.mockResolvedValue(null);
    studio.startRename({ entityId: FLUR, place: "list" });

    actions.renameInPlace({ entityId: FLUR, name: "Flur Licht abends" });
    studio.startRename({ entityId: BAD, place: "list" });
    await flushPromises();

    expect(studio.renaming).toEqual({ entityId: BAD, place: "list" });
  });

  it("Esc discards as before: the field closes, the typed name is gone", async () => {
    const { actions, studio, update } = setUp();
    update.mockRejectedValue(new Error("HA weg"));
    studio.startRename({ entityId: FLUR, place: "list" });
    actions.renameInPlace({ entityId: FLUR, name: "Flur Licht abends" });
    await flushPromises();

    studio.stopRename();

    expect(studio.renaming).toBeNull();
  });
});
