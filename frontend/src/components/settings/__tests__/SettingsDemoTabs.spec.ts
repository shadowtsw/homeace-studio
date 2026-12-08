// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { usePreferencesStore } from "@/stores/preferencesStore";

import SettingsAboutTab from "../SettingsAboutTab.vue";
import SettingsAiTab from "../SettingsAiTab.vue";

function mountTab(component: typeof SettingsAiTab | typeof SettingsAboutTab) {
  return mount(component, {
    global: {
      plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
      stubs: { McpSettingsPanel: { template: "<div class='mcp-panel' />" } },
    },
  });
}

describe("settings in the demo app", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("shows the AI access outside the demo app", () => {
    const tab = mountTab(SettingsAiTab);

    expect(tab.find(".mcp-panel").exists()).toBe(true);
  });

  it("says the AI access is not available in the demo app, without its panel", () => {
    usePreferencesStore().isDemoAddon = true;
    const tab = mountTab(SettingsAiTab);

    expect(tab.find(".mcp-panel").exists()).toBe(false);
    expect(tab.text()).toContain("In der Demo nicht verfügbar.");
  });

  it("names the demo home under „Über HomeAce“ in the demo app only", () => {
    expect(mountTab(SettingsAboutTab).text()).not.toContain("Demo-Zuhause");

    usePreferencesStore().isDemoAddon = true;
    expect(mountTab(SettingsAboutTab).text()).toContain("Demo-Zuhause");
  });
});
