// @vitest-environment jsdom
import { shallowMount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";
import { createI18n } from "vue-i18n";

import App from "@/App.vue";
import de from "@/locales/de";
import { useAdminStore } from "@/stores/adminStore";
import { useAuthStore } from "@/stores/authStore";
import { useMessagesStore } from "@/stores/messagesStore";
import { usePreferencesStore } from "@/stores/preferencesStore";

function setUp() {
  const loadPreferences = vi.spyOn(usePreferencesStore(), "load").mockResolvedValue();
  const loadMessages = vi.spyOn(useMessagesStore(), "load").mockResolvedValue();
  const app = shallowMount(App, {
    global: {
      plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
      stubs: { RouterView: { template: "<studio />" } },
    },
  });
  return { app, loadPreferences, loadMessages };
}

describe("App: which page stands there", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("is the studio, with the user's settings and the backend's texts", () => {
    const { app, loadPreferences, loadMessages } = setUp();

    expect(app.find("studio").exists()).toBe(true);
    expect(loadPreferences).toHaveBeenCalledTimes(1);
    expect(loadMessages).toHaveBeenCalledTimes(1);
  });

  it("is the page of 'administrators only' instead, and nothing of the studio asks", async () => {
    const admin = useAdminStore();
    admin.page = "waiting";
    const { app, loadPreferences, loadMessages } = setUp();

    expect(app.find("admin-page-stub").attributes("page")).toBe("waiting");
    expect(app.find("studio").exists()).toBe(false);
    expect(loadPreferences).not.toHaveBeenCalled();
    expect(loadMessages).not.toHaveBeenCalled();

    // HA answers: the studio opens without a reload
    admin.page = null;
    await nextTick();
    expect(app.find("studio").exists()).toBe(true);
    expect(loadPreferences).toHaveBeenCalledTimes(1);
    expect(loadMessages).toHaveBeenCalledTimes(1);
  });

  it("is the login page in HomeAce's own container, as before", () => {
    useAuthStore().mode = "login";
    const { app, loadPreferences } = setUp();

    expect(app.find("login-page-stub").exists()).toBe(true);
    expect(loadPreferences).not.toHaveBeenCalled();
  });
});
