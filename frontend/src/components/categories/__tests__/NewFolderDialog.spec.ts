// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";

import NewFolderDialog from "../NewFolderDialog.vue";

function mountDialog(allPaths: string[]) {
  return mount(NewFolderDialog, {
    props: { parent: null, allPaths, isBusy: false, isTechnicalDetailsVisible: false },
    global: {
      plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
      stubs: { teleport: true },
    },
  });
}

describe("NewFolderDialog: „Diesen Ordner gibt es schon.“", () => {
  it("stays quiet while the folder is created and its own path is already in the list", async () => {
    const wrapper = mountDialog(["Haus"]);

    await wrapper.find("input").setValue("Garten");
    await wrapper.setProps({ isBusy: true, allPaths: ["Haus", "Garten"] });

    expect(wrapper.text()).not.toContain(de.rename.exists);
  });

  it("reports a name that exists when the dialog opened", async () => {
    const wrapper = mountDialog(["Haus", "Garten"]);

    await wrapper.find("input").setValue("Garten");

    expect(wrapper.text()).toContain(de.rename.exists);
  });

  it("says before the click that a tab cannot go into the name, and does not create it", async () => {
    const wrapper = mountDialog(["Haus"]);

    await wrapper.find("input").setValue(`Gar${String.fromCharCode(9)}ten`);
    expect(wrapper.text()).toContain(de.common.nameCharacters);

    await wrapper.find("form").trigger("submit");
    expect(wrapper.emitted("confirm")).toBeUndefined();
  });

  it("a tab only in the parent folder has its own text: rename that one first", async () => {
    const parent = `Ha${String.fromCharCode(9)}us`;
    const wrapper = mount(NewFolderDialog, {
      props: { parent, allPaths: [parent], isBusy: false, isTechnicalDetailsVisible: false },
      global: {
        plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
        stubs: { teleport: true },
      },
    });

    await wrapper.find("input").setValue("Garten");

    expect(wrapper.text()).toContain(de.common.parentNameCharacters);
    expect(wrapper.text()).not.toContain(de.common.nameCharacters);
  });
});
