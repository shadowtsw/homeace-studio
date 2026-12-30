// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { useAdminStore } from "@/stores/adminStore";
import { useAuthStore } from "@/stores/authStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useToastStore } from "@/stores/toastStore";

import type { Entry } from "@/types/entry";

import AppTopBar from "../AppTopBar.vue";

function setup(props: { isLive: boolean; hasSkippedMessage?: boolean }) {
  const wrapper = mount(AppTopBar, {
    props,
    global: {
      plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
      stubs: { WhatsNewMenu: true, LanguageMenu: true, DemoNote: true, PreviewNote: true },
    },
  });
  const status = () => wrapper.get(".app-top-bar__status");
  return { wrapper, status };
}

describe("AppTopBar", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("says Live while the live stream is open, without a tooltip", () => {
    const { status } = setup({ isLive: true });

    expect(status().text()).toBe("Live · 0 Einträge");
    expect(status().attributes("title")).toBeUndefined();
    expect(status().attributes("data-live-skipped")).toBeUndefined();
  });

  it("counts one entry as one, live and connected (Fund 156)", () => {
    useEntriesStore().entries = [{} as Entry];

    expect(setup({ isLive: true }).status().text()).toBe("Live · 1 Eintrag");
    expect(setup({ isLive: false }).status().text()).toBe("Verbunden · 1 Eintrag");
  });

  it("says Verbunden after a skipped event, and the tooltip says why", () => {
    const { status } = setup({ isLive: true, hasSkippedMessage: true });

    expect(status().text()).toBe("Verbunden · 0 Einträge");
    expect(status().attributes("title")).toBe(de.connection.skipped);
    expect(status().attributes("data-live-skipped")).toBe("");
  });

  it("says Abgemeldet with 'Neu anmelden' in the container when the login ended", async () => {
    const auth = useAuthStore();
    auth.mode = "session";
    auth.sessionState = "loggedOut";
    const relogin = vi.spyOn(auth, "relogin").mockImplementation(() => undefined);
    const { status } = setup({ isLive: false });

    expect(status().attributes("data-auth-state")).toBe("loggedOut");
    expect(status().text()).toContain(de.login.state.loggedOut);
    await status().get("button").trigger("click");
    expect(relogin).toHaveBeenCalled();
  });

  it("says Abgemeldet without a button while another user is logged in (the strip has it)", () => {
    const auth = useAuthStore();
    auth.mode = "session";
    auth.sessionState = "otherUser";
    const { status } = setup({ isLive: false });

    expect(status().text()).toBe(de.login.state.loggedOut);
    expect(status().find("button").exists()).toBe(false);
  });

  it("says Keine Verbindung, never Abgemeldet or Live, while HA refuses HA_TOKEN", () => {
    const auth = useAuthStore();
    auth.mode = "session";
    auth.sessionState = "tokenRefused";
    const { status } = setup({ isLive: true });

    expect(status().text()).toBe(de.connection.failed);
    expect(status().attributes("data-auth-state")).toBeUndefined();
  });

  it("says the same inside HA while HA does not say who is an administrator", () => {
    useAdminStore().isWaiting = true;
    const { status } = setup({ isLive: false });

    expect(status().text()).toBe(de.login.state.waiting);
    expect(status().find("button").exists()).toBe(false);
  });

  it("says Wartet auf Home Assistant without a button, the tooltip says why", () => {
    const auth = useAuthStore();
    auth.mode = "session";
    auth.sessionState = "waiting";
    const { status } = setup({ isLive: false });

    expect(status().text()).toBe(de.login.state.waiting);
    expect(status().attributes("title")).toBe(de.login.waitingNote);
    expect(status().find("button").exists()).toBe(false);
  });

  it("names a blocked login window in a toast", async () => {
    const auth = useAuthStore();
    auth.mode = "session";
    auth.sessionState = "loggedOut";
    vi.spyOn(auth, "relogin").mockImplementation(() => (auth.isWindowBlocked = true));
    const { status } = setup({ isLive: false });

    await status().get("button").trigger("click");

    expect(useToastStore().toasts.map((toast) => toast.text)).toEqual([de.login.windowBlocked]);
  });
});
