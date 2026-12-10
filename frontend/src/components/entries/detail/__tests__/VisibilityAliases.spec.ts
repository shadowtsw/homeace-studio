// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";

import VisibilityAliases from "../VisibilityAliases.vue";

function show(aliases: readonly string[] | null) {
  return mount(VisibilityAliases, {
    props: { aliases, isBusy: false, ownerId: "light.kitchen" },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
}

describe("VisibilityAliases: the aliases of an entry or entity", () => {
  it("says it is loading while the aliases are not there yet", () => {
    const wrapper = show(null);

    expect(wrapper.find(".visibility-aliases__loading").exists()).toBe(true);
    expect(wrapper.find("form").exists()).toBe(false);
  });

  it("adds a new alias and removes one with its ×", async () => {
    const wrapper = show(["Küche"]);

    await wrapper.get("input").setValue("  Kochecke ");
    await wrapper.get("form").trigger("submit");
    await wrapper.get(".visibility-aliases__alias button").trigger("click");

    expect(wrapper.emitted("save")).toEqual([[["Küche", "Kochecke"]], [[]]]);
  });

  it("adds nothing for an alias that differs only in case, and empties the field", async () => {
    const wrapper = show(["Küche"]);

    await wrapper.get("input").setValue("küche");
    await wrapper.get("form").trigger("submit");

    expect(wrapper.emitted("save")).toBeUndefined();
    expect(wrapper.get("input").element.value).toBe("");
  });
});
