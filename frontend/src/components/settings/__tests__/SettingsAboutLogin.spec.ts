// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { ApiError } from "@/services/api";
import { useAuthStore } from "@/stores/authStore";
import { useDraftsStore } from "@/stores/draftsStore";
import { useToastStore } from "@/stores/toastStore";

import SettingsAboutTab from "../SettingsAboutTab.vue";

function mountTab() {
  return mount(SettingsAboutTab, {
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
}

function inContainer(): ReturnType<typeof useAuthStore> {
  const auth = useAuthStore();
  auth.mode = "session";
  auth.userName = "Tim";
  return auth;
}

describe("Settings → Über: logging out in HomeAce's own container", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("shows nothing of it in the app inside HA", () => {
    expect(mountTab().find("[data-login-account]").exists()).toBe(false);
  });

  it("names who is logged in, always visible", () => {
    inContainer();
    const row = mountTab().get("[data-login-account]");

    expect(row.text()).toContain("Angemeldet als Tim");
    expect(row.text()).toContain(de.login.signedInHint);
  });

  it("logs out at once when nothing is unsaved", async () => {
    const auth = inContainer();
    const logout = vi.spyOn(auth, "logout").mockResolvedValue();
    const tab = mountTab();

    await tab.get("[data-login-account] button").trigger("click");

    expect(logout).toHaveBeenCalled();
    expect(tab.text()).not.toContain(de.login.logoutText);
  });

  it("asks the app's question about unsaved work first", async () => {
    const auth = inContainer();
    const logout = vi.spyOn(auth, "logout").mockResolvedValue();
    useDraftsStore().helpers = { "input_number.level": {} as never };
    const tab = mountTab();

    await tab.get("[data-login-account] button").trigger("click");

    expect(logout).not.toHaveBeenCalled();
    expect(tab.text()).toContain(de.save.unsaved);
    expect(tab.text()).toContain(de.login.logoutText);

    await tab.get("form").trigger("submit");
    expect(logout).toHaveBeenCalled();
  });

  it("says so when logging out did not work and stays", async () => {
    const auth = inContainer();
    vi.spyOn(auth, "logout").mockRejectedValue(new ApiError("NETWORK_ERROR", 0));
    const tab = mountTab();

    await tab.get("[data-login-account] button").trigger("click");
    await flushPromises();

    expect(useToastStore().toasts[0]).toMatchObject({
      text: de.login.logoutFailed,
      tone: "error",
    });
    expect(tab.get("[data-login-account] button").attributes("disabled")).toBeUndefined();
  });
});
