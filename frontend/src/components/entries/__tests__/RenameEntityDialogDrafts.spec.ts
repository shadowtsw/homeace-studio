// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { fetchReferences, type EntityReference } from "@/services/renameService";
import { useDraftsStore } from "@/stores/draftsStore";
import { useEntriesStore } from "@/stores/entriesStore";
import type { Entry, RenameTarget } from "@/types/entry";

import RenameEntityDialog from "../RenameEntityDialog.vue";

vi.mock("@/services/renameService", () => ({
  fetchReferences: vi.fn<() => Promise<EntityReference[]>>(),
}));

const OLD = "light.flur";

async function open() {
  const wrapper = mount(RenameEntityDialog, {
    props: {
      entry: { entityId: OLD, name: "Flur" } as RenameTarget,
      preset: null,
      takenIds: new Set<string>(),
      isBusy: false,
    },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
  await flushPromises();
  return wrapper;
}

beforeEach(() => {
  setActivePinia(createPinia());
  useEntriesStore().entries = [{ entityId: "automation.bp", name: "Bewegung" } as Entry];
  useDraftsStore().keepBlueprintValues({
    entityId: "automation.bp",
    saved: {},
    value: { a: OLD, b: OLD },
  });
});

describe("RenameEntityDialog names unsaved edits with the ID before the click (Frage 3)", () => {
  it("a saved reference with unsaved edits shows both counts", async () => {
    vi.mocked(fetchReferences).mockResolvedValue([
      {
        entityId: "automation.bp",
        name: "Bewegung",
        kind: "automation",
        count: 1,
        isEditable: true,
      },
    ]);
    const wrapper = await open();

    const row = wrapper.find(".rename-refs li");
    expect(row.text()).toContain("Bewegung");
    expect(row.text()).toContain("eine Stelle");
    expect(row.find("[data-rename-draft]").text()).toBe("2 Stellen in ungespeicherten Änderungen");
  });

  it("only unsaved edits name it: the row is there, and the box to rename them", async () => {
    vi.mocked(fetchReferences).mockResolvedValue([]);
    const wrapper = await open();

    expect(wrapper.text()).not.toContain(de.renameId.none);
    expect(wrapper.find(".rename__check").text()).toBe(de.renameId.withDrafts);
    expect(wrapper.find(".rename-refs li").text()).toContain("Bewegung");
  });

  it("nothing names it: the dialog says so, as before", async () => {
    vi.mocked(fetchReferences).mockResolvedValue([]);
    useDraftsStore().dropBlueprintValues("automation.bp");
    const wrapper = await open();

    expect(wrapper.text()).toContain(de.renameId.none);
    expect(wrapper.find(".rename__check").exists()).toBe(false);
  });
});
