// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { renameEntity, type RenameResult } from "@/services/renameService";
import { useDetailTabsStore } from "@/stores/detailTabsStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useStudioStore } from "@/stores/studioStore";
import type { RenameTarget } from "@/types/entry";

import { useEntryActions } from "../useEntryActions";

vi.mock("@/services/renameService", async (original) => ({
  ...(await original<typeof import("@/services/renameService")>()),
  renameEntity: vi.fn<() => Promise<RenameResult>>(),
}));

const OLD = "light.flur";
const NEW = "light.eingang";
const OTHER = "script.abends";
const THIRD = "scene.film";

/** Renames the light; `whileListed` runs while the list still shows its old row. */
async function rename(whileListed: () => void): Promise<void> {
  vi.mocked(renameEntity).mockResolvedValue({ entityId: NEW, updated: [], skipped: [] });
  vi.spyOn(useEntriesStore(), "load").mockImplementation(async () => whileListed());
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
  actions.startRenameId({ entry: { entityId: OLD, name: "Flur" } as RenameTarget, preset: null });
  await actions.confirmRenameId({ newEntityId: NEW, withReferences: false });
}

const openIds = () => useDetailTabsStore().tabs.map((tab) => tab.entityId);

beforeEach(() => {
  localStorage.clear();
  setActivePinia(createPinia());
  useStudioStore().selectEntry(OLD);
  useDetailTabsStore().openMany([OTHER, THIRD]);
});

describe("a new entity ID while its old row can still be clicked", () => {
  it("the old row clicked: the entry is shown in its tab, none is left on the old ID", async () => {
    const studio = useStudioStore();

    await rename(() => studio.selectEntry(OLD));

    expect(studio.selectedEntityId).toBe(NEW);
    expect(openIds()).toEqual([NEW, OTHER, THIRD]);
  });

  it("the old row clicked and gone on from: no tab stays on the old ID in the background", async () => {
    const studio = useStudioStore();
    const tabs = useDetailTabsStore();

    await rename(() => {
      studio.selectEntry(OLD);
      tabs.activate(tabs.tabs[1]?.key ?? -1);
    });

    expect(studio.selectedEntityId).toBe(OTHER);
    expect(openIds()).toEqual([NEW, OTHER, THIRD]);
  });

  it("without such a click every tab stays as it is", async () => {
    await rename(() => undefined);

    expect(useStudioStore().selectedEntityId).toBe(THIRD);
    expect(openIds()).toEqual([NEW, OTHER, THIRD]);
  });
});
