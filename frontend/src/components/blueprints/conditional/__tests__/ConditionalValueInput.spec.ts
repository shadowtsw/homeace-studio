// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";

import ConditionalValueInput from "../ConditionalValueInput.vue";

const mountText = (value: string) =>
  mount(ConditionalValueInput, {
    props: { field: "text", value, unit: "", label: "Wert", isMissing: false },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });

describe("a text in a row of „Je nachdem“ (0.18, Fund 179)", () => {
  it("keeps the line breaks of a text over several lines, also while they are deleted", async () => {
    const wrapper = mountText("One\nTwo");
    expect(wrapper.get("textarea").element.value).toBe("One\nTwo");
    await wrapper.get("textarea").setValue("One\nTwo!");
    expect(wrapper.emitted("update")).toEqual([["One\nTwo!"]]);
    await wrapper.setProps({ value: "One" });
    expect(wrapper.find("textarea").exists()).toBe(true);
  });

  it("stays a field of one line for any other text", () => {
    expect(mountText("One").find("textarea").exists()).toBe(false);
  });
});
