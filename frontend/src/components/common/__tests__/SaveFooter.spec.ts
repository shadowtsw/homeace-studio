// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";

import SaveFooter from "../SaveFooter.vue";

function setup(props: Partial<InstanceType<typeof SaveFooter>["$props"]> = {}) {
  const wrapper = mount(SaveFooter, {
    props: { isSaving: false, ...props },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });

  return { wrapper, saveButton: () => wrapper.get(".btn--primary") };
}

describe("SaveFooter: required fields and wrong values", () => {
  it("dims the button while a required field is empty but still asks to save", async () => {
    const { wrapper, saveButton } = setup({ isIncomplete: true });

    expect(saveButton().classes()).toContain("btn--dimmed");
    expect(saveButton().attributes("disabled")).toBeUndefined();
    expect(saveButton().attributes("aria-disabled")).toBe("true");

    await saveButton().trigger("click");

    expect(wrapper.emitted("save")).toHaveLength(1);
  });

  it("names what is still missing next to the button", () => {
    const { wrapper } = setup({ isIncomplete: true, openLabels: ["Minimum", "Maximum"] });

    expect(wrapper.get(".missing-note").text()).toBe("Noch offen: Minimum, Maximum");
  });

  it("on a wrong value saves nothing and says why next to the button", async () => {
    const { wrapper, saveButton } = setup({
      blockedBy: "Erst die markierte Einstellung korrigieren",
    });

    expect(wrapper.find(".missing-note").exists()).toBe(false);
    await saveButton().trigger("click");

    expect(wrapper.emitted("save")).toBeUndefined();
    expect(wrapper.get(".missing-note").text()).toBe("Erst die markierte Einstellung korrigieren");

    await wrapper.setProps({ blockedBy: null });

    expect(wrapper.find(".missing-note").exists()).toBe(false);
    expect(saveButton().classes()).not.toContain("btn--dimmed");
  });
});
