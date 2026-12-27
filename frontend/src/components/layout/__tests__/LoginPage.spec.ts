// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { useAuthStore } from "@/stores/authStore";
import * as pageAddress from "@/utils/auth/pageAddress";

import LoginPage from "../LoginPage.vue";

vi.mock("@/utils/auth/pageAddress", async (original) => ({
  ...(await original<typeof import("@/utils/auth/pageAddress")>()),
  goTo: vi.fn<(url: string) => void>(),
  closeThisWindow: vi.fn<() => void>(),
}));

function mountPage() {
  return mount(LoginPage, {
    global: {
      plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
      stubs: { WhatsNewMenu: true, LanguageMenu: true, DemoNote: true, PreviewNote: true },
    },
  });
}

describe("LoginPage (HomeAce in its own container)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    useAuthStore().mode = "login";
    vi.clearAllMocks();
  });

  it("shows only the name and the language above the card, no status and no gear", () => {
    const page = mountPage();

    expect(page.find(".app-top-bar__name").text()).toBe("HomeAce Studio");
    expect(page.find("language-menu-stub").exists()).toBe(true);
    expect(page.find(".app-top-bar__status").exists()).toBe(false);
    expect(page.find("whats-new-menu-stub").exists()).toBe(false);
    expect(page.find(`[aria-label="${de.settings.open}"]`).exists()).toBe(false);
    expect(page.find(".app-top-bar__tagline").exists()).toBe(false);
  });

  it("has no line on the first visit", () => {
    const page = mountPage();

    expect(page.find("h1").text()).toBe(de.login.title);
    expect(page.find("[data-login-reason]").exists()).toBe(false);
    expect(page.text()).toContain(de.login.how);
  });

  it("warns above the button when the account is no admin", () => {
    useAuthStore().reason = "notAdmin";
    const line = mountPage().get("[data-login-reason]");

    expect(line.text()).toBe(de.login.reason.notAdmin);
    expect(line.classes()).toContain("login-page__why--warn");
  });

  it("says neutrally that the user logged out", () => {
    useAuthStore().reason = "loggedOut";
    const line = mountPage().get("[data-login-reason]");

    expect(line.text()).toBe("Du bist abgemeldet.");
    expect(line.classes()).not.toContain("login-page__why--warn");
  });

  it("goes to HA's page in this tab, and the line goes away with the click", async () => {
    useAuthStore().reason = "busy";
    const page = mountPage();

    await page.get(".login-page__go").trigger("click");

    await vi.waitFor(() => expect(pageAddress.goTo).toHaveBeenCalledWith("api/auth/login"));
    expect(page.find("[data-login-reason]").exists()).toBe(false);
    expect(page.get(".login-page__go").attributes("aria-busy")).toBe("true");
  });

  it("stays and names the reason when the backend refuses the start; the button is free again", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn<typeof globalThis.fetch>()
        .mockResolvedValue(new Response("HomeAce Studio only takes changes", { status: 403 })),
    );
    const page = mountPage();

    await page.get(".login-page__go").trigger("click");

    await vi.waitFor(() =>
      expect(page.get("[data-login-reason]").text()).toBe(de.login.reason.refused),
    );
    expect(page.get("[data-login-reason]").classes()).toContain("login-page__why--warn");
    expect(page.get(".login-page__go").attributes("disabled")).toBeUndefined();
    expect(pageAddress.goTo).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("in the window of 'Neu anmelden' says the work stays and offers to close it", async () => {
    const auth = useAuthStore();
    auth.isLoginWindow = true;
    auth.reason = "notAdmin";
    const page = mountPage();

    expect(page.text()).toContain(de.login.workStays);
    await page.get("button.btn:not(.btn--primary)").trigger("click");

    expect(pageAddress.closeThisWindow).toHaveBeenCalled();
  });

  it("frees the button again when „Zurück“ from HA's page brings this page back", async () => {
    const page = mountPage();
    await page.get(".login-page__go").trigger("click");

    const event = new Event("pageshow") as PageTransitionEvent;
    Object.defineProperty(event, "persisted", { value: true });
    window.dispatchEvent(event);
    await page.vm.$nextTick();

    expect(page.get(".login-page__go").attributes("disabled")).toBeUndefined();
  });
});
