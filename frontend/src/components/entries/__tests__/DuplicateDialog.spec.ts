// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";

import DuplicateDialog from "../DuplicateDialog.vue";

function setUp() {
  return mount(DuplicateDialog, {
    props: { name: "Flur aus", isBusy: false },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
}

describe("DuplicateDialog (Frage 1, owner 22.12.)", () => {
  it("names the entry and asks whether the unsaved changes go into the copy", () => {
    const wrapper = setUp();

    expect(wrapper.find("h2").text()).toBe("„Flur aus“ duplizieren");
    expect(wrapper.text()).toContain(de.duplicate.text);
    expect(wrapper.findAll("button").map((button) => button.text())).toEqual([
      "Abbrechen",
      "Ohne Änderungen",
      "Mit Änderungen",
    ]);
  });

  it("each button says what the user chose; Enter takes the changes along", async () => {
    const wrapper = setUp();

    await wrapper.find("[data-duplicate-without]").trigger("click");
    await wrapper.find("form").trigger("submit");
    await wrapper.findAll("button")[0]?.trigger("click");

    expect(wrapper.emitted("choose")).toEqual([[false], [true]]);
    expect(wrapper.emitted("cancel")).toHaveLength(1);
  });
});
