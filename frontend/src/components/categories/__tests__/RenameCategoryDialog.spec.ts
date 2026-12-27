// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";

import RenameCategoryDialog from "../RenameCategoryDialog.vue";

function mountDialog(allPaths: string[]) {
  return mount(RenameCategoryDialog, {
    props: { folderPath: "Haus/A", allPaths, isBusy: false },
    global: {
      plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
      stubs: { teleport: true },
    },
  });
}

describe("RenameCategoryDialog: „Diesen Ordner gibt es schon.“", () => {
  it("stays quiet while the rename runs and its own new path is already in the list", async () => {
    const wrapper = mountDialog(["Haus", "Haus/A", "Haus/A/Unter"]);

    await wrapper.find("input").setValue("B");
    // The rename has run: the folders were reloaded, "Haus/B" exists now, the dialog is still open.
    await wrapper.setProps({ isBusy: true, allPaths: ["Haus", "Haus/B", "Haus/B/Unter"] });

    expect(wrapper.text()).not.toContain(de.rename.exists);
    // The preview keeps showing old → new.
    expect(wrapper.text()).toContain("Haus/A");
    expect(wrapper.text()).toContain("Haus/A/Unter");
    expect(wrapper.text()).toContain("Haus/B/Unter");
  });

  it("still reports a name that was taken when the dialog opened", async () => {
    const wrapper = mountDialog(["Haus", "Haus/A", "Haus/B"]);

    await wrapper.find("input").setValue("B");

    expect(wrapper.text()).toContain(de.rename.exists);
  });

  it("says before the click that a tab cannot go into the new name", async () => {
    const wrapper = mountDialog(["Haus", "Haus/A"]);

    await wrapper.find("input").setValue(`B${String.fromCharCode(9)}C`);
    expect(wrapper.text()).toContain(de.common.nameCharacters);
  });

  it("a tab only in the parent folder has its own text: rename that one first", async () => {
    const folderPath = `Ha${String.fromCharCode(9)}us/A`;
    const wrapper = mount(RenameCategoryDialog, {
      props: { folderPath, allPaths: [folderPath], isBusy: false },
      global: {
        plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
        stubs: { teleport: true },
      },
    });

    await wrapper.find("input").setValue("B");

    expect(wrapper.text()).toContain(de.common.parentNameCharacters);
    expect(wrapper.text()).not.toContain(de.common.nameCharacters);
  });
});
