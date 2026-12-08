// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";

import FolderPathField from "../FolderPathField.vue";
import FolderTreePanel from "../FolderTreePanel.vue";

const i18n = () => createI18n({ legacy: false, locale: "de", messages: { de } });
const FOLDERS = ["Haus", "Haus/Küche", "Garten"];

const panel = () =>
  mount(FolderTreePanel, {
    props: { folders: FOLDERS, current: "" },
    global: { plugins: [i18n()] },
  });

describe("FolderTreePanel: a new folder (0.17-Fund 3)", () => {
  it("offers a search that names no folder as a new one, also deeper, and picks it", async () => {
    const wrapper = panel();
    await wrapper.get("[data-folder-search]").setValue(" Haus / Bad ");

    const take = wrapper.get("[data-folder-take-new]");
    expect(take.text()).toBe("„Haus/Bad“ als neuen Ordner nehmen");
    await take.trigger("click");
    expect(wrapper.emitted("pick")).toEqual([["Haus/Bad"]]);
  });

  it("offers nothing new when a folder has that path, case ignored", async () => {
    const wrapper = panel();
    await wrapper.get("[data-folder-search]").setValue("haus/küche");
    expect(wrapper.find("[data-folder-take-new]").exists()).toBe(false);
    expect(wrapper.find("[data-folder-row='Haus/Küche']").exists()).toBe(true);
  });

  it("names a subfolder right in the tree with the folder's „+“, Escape drops it", async () => {
    const wrapper = panel();
    await wrapper.get("[data-folder-add='Garten']").trigger("click");
    const name = wrapper.get("[data-folder-naming]");
    expect(name.attributes("aria-label")).toBe("Unterordner in „Garten“ anlegen");

    await name.trigger("keydown", { key: "Escape" });
    expect(wrapper.find("[data-folder-naming]").exists()).toBe(false);
    expect(wrapper.emitted("pick")).toBeUndefined();
    expect(wrapper.emitted("close")).toBeUndefined();

    await wrapper.get("[data-folder-add='Garten']").trigger("click");
    await wrapper.get("[data-folder-naming]").setValue("Beet");
    await wrapper.get("[data-folder-naming]").trigger("keydown", { key: "Enter" });
    expect(wrapper.emitted("pick")).toEqual([["Garten/Beet"]]);
  });
});

describe("FolderPathField: the mark „neu“", () => {
  const field = (modelValue: string) =>
    mount(FolderPathField, {
      props: { modelValue, folders: FOLDERS, label: "Ordner" },
      global: { plugins: [i18n()] },
    });

  it("marks a path no folder has, never a known folder, an empty field or a placeholder", () => {
    expect(field("Haus/Bad").find("[data-folder-new]").text()).toBe("neu");
    expect(field("haus/küche ").find("[data-folder-new]").exists()).toBe(false);
    expect(field("").find("[data-folder-new]").exists()).toBe(false);
    expect(field("Licht/{Bereich}").find("[data-folder-new]").exists()).toBe(false);
  });
});
