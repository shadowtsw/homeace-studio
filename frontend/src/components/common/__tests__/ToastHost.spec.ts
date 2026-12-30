// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";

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

  // Fund 125: jsdom lays nothing out, so the rules themselves are read
  it("lets clicks through beside the messages, which take them themselves", () => {
    const source = readFileSync(join(__dirname, "..", "ToastHost.vue"), "utf8");
    const rule = (name: string): string =>
      new RegExp(`\n\\${name} \\{[^}]*\\}`).exec(source)?.[0] ?? "";

    expect(rule(".toast-host")).toContain("pointer-events: none;");
    expect(rule(".toast-host__toast")).toContain("pointer-events: auto;");
  });

  it("has no second line without one", async () => {
    const wrapper = setup();
    useToastStore().show({ text: "Gespeichert" });
    await wrapper.vm.$nextTick();

    expect(wrapper.find("[data-toast-detail]").exists()).toBe(false);
  });
});
