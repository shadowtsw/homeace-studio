// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { useEntitySortingStore } from "@/stores/entitySortingStore";

import SortingFolderPick from "../SortingFolderPick.vue";

function setUp() {
  const pinia = createPinia();
  setActivePinia(pinia);
  const pick = vi.spyOn(useEntitySortingStore(), "pick").mockImplementation(() => undefined);
  const wrapper = mount(SortingFolderPick, {
    props: { bundleKey: "device:1", target: "House", alternatives: [], folderOptions: ["House"] },
    global: { plugins: [pinia, createI18n({ legacy: false, locale: "de", messages: { de } })] },
    attachTo: document.body,
  });
  return { wrapper, pick };
}

describe("SortingFolderPick", () => {
  it("has no button of its own for a new folder any more (owner 08.12.)", async () => {
    const { wrapper } = setUp();
    await wrapper.find(".bundle-row__pick-button").trigger("click");
    expect(wrapper.find("[data-folder-search]").exists()).toBe(true);
    expect(wrapper.text()).not.toContain("Neuer Ordner …");
    wrapper.unmount();
  });

  it("takes a new folder from the tree's search, like every folder field (0.17-Fund 3)", async () => {
    const { wrapper, pick } = setUp();
    await wrapper.find(".bundle-row__pick-button").trigger("click");
    await wrapper.find("[data-folder-search]").setValue("House/Cellar");
    await wrapper.find("[data-folder-take-new]").trigger("click");
    expect(pick).toHaveBeenCalledWith({ key: "device:1", target: "House/Cellar" });
    expect(wrapper.find("[data-folder-search]").exists()).toBe(false);
    wrapper.unmount();
  });
});
