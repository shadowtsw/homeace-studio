// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import SettingsTopicText from "@/components/settings/SettingsTopicText.vue";
import { GOOD_TO_KNOW_TOPIC } from "@/constants/settings";
import de from "@/locales/de";
import { useSurroundingsStore } from "@/stores/surroundingsStore";

import VersionsGuide from "../VersionsGuide.vue";

const i18n = () => createI18n({ legacy: false, locale: "de", messages: { de } });

/** Mounts with the demo app's mark on or off (the place the backend names). */
function setup(component: typeof VersionsGuide | typeof SettingsTopicText, isDemoAddon: boolean) {
  useSurroundingsStore().place = isDemoAddon ? "demoApp" : "app";
  return mount(component, {
    props: { topic: GOOD_TO_KNOW_TOPIC.versions },
    global: { plugins: [i18n()] },
  });
}

describe("versions: the size limit of the demo app, a fixed sentence (owner 10.12.)", () => {
  beforeEach(() => {
    localStorage.clear();
    setActivePinia(createPinia());
  });

  it("the guide of the tab „Versionen“ says it only in the demo app", () => {
    expect(setup(VersionsGuide, true).find("[data-versions-demo-storage]").text()).toBe(
      de.versions.demoStorage,
    );
    expect(setup(VersionsGuide, false).find("[data-versions-demo-storage]").exists()).toBe(false);
  });

  it("„Gut zu wissen“ → „Versionen und Papierkorb“ says it only in the demo app", () => {
    expect(setup(SettingsTopicText, true).find("[data-versions-demo-storage]").text()).toBe(
      de.versions.demoStorage,
    );
    expect(setup(SettingsTopicText, false).find("[data-versions-demo-storage]").exists()).toBe(
      false,
    );
  });
});
