// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "vue";
import { createI18n } from "vue-i18n";
import { createMemoryHistory, createRouter, type Router } from "vue-router";

import { GOOD_TO_KNOW_TOPICS, TUTORIAL_URL } from "@/constants/settings";
import de from "@/locales/de";
import en from "@/locales/en";
import { useSettingsWindowStore } from "@/stores/settingsWindowStore";

import SettingsAboutTab from "../SettingsAboutTab.vue";
import SettingsGoodToKnowTab from "../SettingsGoodToKnowTab.vue";

let router: Router;

const mountTab = (component: typeof SettingsAboutTab | typeof SettingsGoodToKnowTab) =>
  mount(component, {
    global: {
      plugins: [createI18n({ legacy: false, locale: "de", messages: { de, en } }), router],
    },
  });

// The settings window's store reads the router, as in the real app
beforeEach(async () => {
  router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/", component: { render: () => null } }],
  });
  const pinia = createPinia();
  createApp({ render: () => null })
    .use(pinia)
    .use(router);
  setActivePinia(pinia);
  await router.replace("/");
});

describe("the link to the tutorial site (0.17.1)", () => {
  it("is a row under „Über HomeAce“ that opens in the browser and says it is in English", () => {
    const row = mountTab(SettingsAboutTab)
      .findAll(".settings-row")
      .find((item) => item.text().includes("Anleitung mit kurzen Filmen"));
    expect(row?.text()).toContain("Auf Englisch, öffnet sich im Browser");
    const link = row?.get("a");
    expect(link?.attributes("href")).toBe(TUTORIAL_URL);
    expect(link?.attributes("target")).toBe("_blank");
    expect(link?.attributes("rel")).toBe("noopener noreferrer");
  });

  it("is one line on top of „Gut zu wissen“ in the tab view and in the list view", () => {
    const settingsWindow = useSettingsWindowStore();
    for (const isList of [false, true]) {
      settingsWindow.reportTabsOverflow(isList);
      const tab = mountTab(SettingsGoodToKnowTab);
      expect(tab.find(".good-to-know-page").exists()).toBe(!isList);
      expect(tab.get(".settings-watch").text()).toBe(
        "Lieber ansehen? Die Tutorial-Seite zeigt jeden Handgriff als kurzen Film (Englisch).",
      );
      expect(tab.get("[data-tutorial-link]").attributes("href")).toBe(TUTORIAL_URL);
      expect(tab.get("[data-tutorial-link]").attributes("rel")).toBe("noopener noreferrer");
    }
  });

  it("is no topic: the site's own „Good to know“ page does not list a link to itself", () => {
    expect(GOOD_TO_KNOW_TOPICS.map((entry) => entry.topic)).not.toContain("watchInstead");
    expect(Object.keys(en.settings.goodToKnow)).not.toContain("watchInstead");
  });
});
