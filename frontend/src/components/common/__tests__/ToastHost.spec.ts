// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { useToastStore } from "@/stores/toastStore";

import ToastHost from "../ToastHost.vue";

function setup() {
  return mount(ToastHost, {
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
}

describe("ToastHost", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("shows a second line under the text, as plain text (0.17.3, C5)", async () => {
    const wrapper = setup();
    useToastStore().show({ text: "„Flur“ ist wieder da.", detail: "<b>automation.flur_2</b>" });
    await wrapper.vm.$nextTick();

    expect(wrapper.get(".toast-host__toast").text()).toContain("„Flur“ ist wieder da.");
    const detail = wrapper.get("[data-toast-detail]");
    expect(detail.text()).toBe("<b>automation.flur_2</b>");
    expect(detail.find("b").exists()).toBe(false);
  });

  it("has no second line without one", async () => {
    const wrapper = setup();
    useToastStore().show({ text: "Gespeichert" });
    await wrapper.vm.$nextTick();

    expect(wrapper.find("[data-toast-detail]").exists()).toBe(false);
  });
});
