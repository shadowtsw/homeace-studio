// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import en from "@/locales/en";
import es from "@/locales/es";
import fr from "@/locales/fr";
import ru from "@/locales/ru";
import type { AdminPageKind } from "@/stores/adminStore";

import AdminPage from "../AdminPage.vue";

const messages = { de, en, fr, es, ru };

function mountPage(page: AdminPageKind, locale: keyof typeof messages = "de") {
  return mount(AdminPage, {
    props: { page },
    global: {
      plugins: [createI18n({ legacy: false, locale, messages })],
      stubs: { WhatsNewMenu: true, LanguageMenu: true, DemoNote: true, PreviewNote: true },
    },
  });
}

describe("AdminPage", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("says that HomeAce Studio is for administrators only, and whom to ask", () => {
    const page = mountPage("refused");

    expect(page.get("h1").text()).toBe(
      "HomeAce Studio ist nur für Administratoren von Home Assistant.",
    );
    expect(page.get("main p").text()).toBe(
      "Bitte jemanden mit Administrator-Rechten, dein Konto freizuschalten.",
    );
  });

  it("says that HA does not answer, and that it tries again", () => {
    const page = mountPage("waiting");

    expect(page.get("h1").text()).toBe("Home Assistant antwortet gerade nicht.");
    expect(page.get("main p").text()).toBe("HomeAce versucht es gleich noch einmal.");
  });

  it("shows only the name and the language above the card", () => {
    const page = mountPage("refused");

    expect(page.get(".app-top-bar__name").text()).toBe("HomeAce Studio");
    expect(page.find("language-menu-stub").exists()).toBe(true);
    expect(page.find(".app-top-bar__status").exists()).toBe(false);
    expect(page.find("whats-new-menu-stub").exists()).toBe(false);
    expect(page.find(".app-top-bar__tagline").exists()).toBe(false);
  });

  it.each(["en", "fr", "es", "ru"] as const)("speaks %s", (locale) => {
    for (const kind of ["refused", "waiting"] as const) {
      const text = mountPage(kind, locale).get("main").text();
      expect(text).toContain(messages[locale].adminOnly[kind].title);
      expect(text).not.toContain(de.adminOnly[kind].title);
    }
  });
});
