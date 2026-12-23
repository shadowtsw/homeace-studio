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
const FAILED =
  "Die Suche nach den Verweisen ist gescheitert. Beim Ändern sucht HomeAce Studio noch einmal und passt sie mit an.";

/** The dialog after the search for the references has failed. */
async function openFailed() {
  vi.mocked(fetchReferences).mockRejectedValue(new Error("no answer"));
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
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

// Counter-review of Session 195, Hinweis H: a failed search read "Kein Ablauf … benutzt diese ID.",
// though nobody knew
describe("RenameEntityDialog: the search for the references fails", () => {
  it("says that the search failed and what the rename does, never that nobody uses the ID", async () => {
    const wrapper = await openFailed();

    expect(wrapper.get("[data-rename-search-failed]").text()).toBe(FAILED);
    expect(wrapper.text()).not.toContain(de.renameId.none);
    expect(wrapper.text()).not.toContain(de.renameId.loading);
    // Nothing to tick: the rename searches again itself
    expect(wrapper.find(".rename__check").exists()).toBe(false);
  });

  it("the button is free, and the rename is asked with the references, as the sentence says", async () => {
    const wrapper = await openFailed();
    await wrapper.find("input.field-input").setValue("diele");
    const button = wrapper.get('button[type="submit"]');

    expect(button.classes()).not.toContain("btn--dimmed");
    expect(button.attributes("title")).toBeUndefined();

    await wrapper.find("form").trigger("submit");

    expect(wrapper.emitted("confirm")).toEqual([["light.diele", true]]);
  });

  it("unsaved edits that name the ID are still listed: the page knows them itself", async () => {
    useEntriesStore().entries = [{ entityId: "automation.bp", name: "Bewegung" } as Entry];
    useDraftsStore().keepBlueprintValues({
      entityId: "automation.bp",
      saved: {},
      value: { a: OLD, b: OLD },
    });

    const wrapper = await openFailed();

    expect(wrapper.get("[data-rename-search-failed]").text()).toBe(FAILED);
    expect(wrapper.find(".rename__check").text()).toBe(de.renameId.withDrafts);
    expect(wrapper.find(".rename-refs li").text()).toContain("Bewegung");
  });

  it("a search that worked and found nothing still says that nobody uses the ID", async () => {
    vi.mocked(fetchReferences).mockResolvedValue([]);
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

    expect(wrapper.text()).toContain(de.renameId.none);
    expect(wrapper.find("[data-rename-search-failed]").exists()).toBe(false);
  });
});
