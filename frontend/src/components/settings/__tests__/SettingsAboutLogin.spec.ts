// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import DialogFrame from "@/components/common/DialogFrame.vue";
import de from "@/locales/de";
import { ApiError } from "@/services/api";
import * as authTabs from "@/services/authTabs";
import { useAuthStore } from "@/stores/authStore";
import { useDraftsStore } from "@/stores/draftsStore";
import { useToastStore } from "@/stores/toastStore";

import SettingsAboutTab from "../SettingsAboutTab.vue";

const TIM = { userId: "u1", userName: "Tim" };
const ANNA = { userId: "u2", userName: "Anna" };

function mountTab() {
  return mount(SettingsAboutTab, {
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
}

function inContainer(): ReturnType<typeof useAuthStore> {
  const auth = useAuthStore();
  auth.mode = "session";
  auth.userId = TIM.userId;
  auth.userName = TIM.userName;
  return auth;
}

vi.mock("@/services/authTabs", async (original) => ({
  ...(await original<typeof authTabs>()),
  askTabsForUnsavedWork: vi.fn<typeof authTabs.askTabsForUnsavedWork>(),
}));

describe("Settings → Über: logging out in HomeAce's own container", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.mocked(authTabs.askTabsForUnsavedWork).mockResolvedValue([]);
  });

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
    await flushPromises();

    expect(logout).toHaveBeenCalled();
    expect(tab.text()).not.toContain(de.login.logoutText);
  });

  it("asks when another tab has unsaved work; „Abbrechen“ keeps everybody logged in", async () => {
    const auth = inContainer();
    const logout = vi.spyOn(auth, "logout").mockResolvedValue();
    vi.mocked(authTabs.askTabsForUnsavedWork).mockResolvedValue([TIM]);
    const tab = mountTab();

    await tab.get("[data-login-account] button").trigger("click");
    await flushPromises();

    expect(tab.text()).toContain(de.save.unsaved);
    expect(tab.text()).toContain(de.login.logoutOtherTabText);
    expect(tab.text()).not.toContain(de.login.logoutText);

    await tab.get("form button[type='button'].btn:not(.confirm-dialog__danger)").trigger("click");
    expect(tab.find("form").exists()).toBe(false);
    expect(logout).not.toHaveBeenCalled();
  });

  it("names both places when this tab and another one have unsaved work", async () => {
    inContainer();
    useDraftsStore().helpers = { "input_number.level": {} as never };
    vi.mocked(authTabs.askTabsForUnsavedWork).mockResolvedValue([TIM]);
    const tab = mountTab();

    await tab.get("[data-login-account] button").trigger("click");
    await flushPromises();

    expect(tab.text()).toContain(de.login.logoutText);
    expect(tab.text()).toContain(de.login.logoutOtherTabText);
  });

  it.each([
    { owners: [ANNA], names: "Anna" },
    { owners: [ANNA, TIM, ANNA], names: "Anna und Tim" },
    // Only text, never markup
    { owners: [{ userId: "u3", userName: "<b>Eve</b>" }], names: "<b>Eve</b>" },
  ])("names whose work it is when a tab still holds another user's: $names", async (work) => {
    inContainer();
    vi.mocked(authTabs.askTabsForUnsavedWork).mockResolvedValue(work.owners);
    const tab = mountTab();

    await tab.get("[data-login-account] button").trigger("click");
    await flushPromises();

    expect(tab.text()).toContain(
      `In einem anderen Browser-Tab sind noch nicht gespeicherte Änderungen von ${work.names}, sie gehen dabei verloren.`,
    );
    expect(tab.text()).not.toContain(de.login.logoutOtherTabText);
  });

  it("asks the app's question about unsaved work first", async () => {
    const auth = inContainer();
    const logout = vi.spyOn(auth, "logout").mockResolvedValue();
    useDraftsStore().helpers = { "input_number.level": {} as never };
    const tab = mountTab();

    await tab.get("[data-login-account] button").trigger("click");
    await flushPromises();

    expect(logout).not.toHaveBeenCalled();
    expect(tab.text()).not.toContain(de.login.logoutOtherTabText);
    expect(tab.text()).toContain(de.save.unsaved);
    expect(tab.text()).toContain(de.login.logoutText);

    await tab.get("form").trigger("submit");
    expect(logout).toHaveBeenCalled();
  });

  it.each([
    { case: "nothing is unsaved", hasWorkHere: false, hasWorkElsewhere: false, isDecided: true },
    { case: "this tab has work", hasWorkHere: true, hasWorkElsewhere: false, isDecided: false },
    { case: "another tab has work", hasWorkHere: false, hasWorkElsewhere: true, isDecided: false },
  ])("closing the tab while the others are asked, $case: logs out $isDecided", async (work) => {
    const auth = inContainer();
    const stop = vi.fn<() => void>();
    const whenClosed = vi.spyOn(auth, "logoutWhenClosed").mockReturnValue(stop);
    const logout = vi.spyOn(auth, "logout").mockResolvedValue();
    let answer!: (owners: (typeof TIM)[]) => void;
    vi.mocked(authTabs.askTabsForUnsavedWork).mockImplementation((onOwner) => {
      if (work.hasWorkElsewhere) onOwner?.();
      return new Promise((resolve) => (answer = resolve));
    });
    if (work.hasWorkHere) useDraftsStore().helpers = { "input_number.level": {} as never };
    const tab = mountTab();

    await tab.get("[data-login-account] button").trigger("click");
    expect(whenClosed.mock.calls[0]?.[0]()).toBe(work.isDecided);
    expect(stop).not.toHaveBeenCalled();

    // From here on the question decides, or the logout itself watches the page
    answer(work.hasWorkElsewhere ? [TIM] : []);
    await flushPromises();
    expect(stop).toHaveBeenCalledTimes(1);
    expect(logout).toHaveBeenCalledTimes(work.isDecided ? 1 : 0);
  });

  it("Escape does not close the question any more once logging out runs", async () => {
    const auth = inContainer();
    let fail!: (reason: Error) => void;
    vi.spyOn(auth, "logout").mockReturnValue(new Promise((_, reject) => (fail = reject)));
    useDraftsStore().helpers = { "input_number.level": {} as never };
    const tab = mountTab();
    // A click beside the dialog closes through the same event as Escape
    const close = async (): Promise<void> => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true }));
      await flushPromises();
    };
    const isOpen = (): boolean => tab.findComponent(DialogFrame).exists();

    await tab.get("[data-login-account] button").trigger("click");
    await flushPromises();
    await close();
    expect(isOpen()).toBe(false);

    await tab.get("[data-login-account] button").trigger("click");
    await flushPromises();
    await tab.get("form").trigger("submit");
    await close();
    expect(isOpen()).toBe(true);

    // It did not work: the question goes and the toast says why, as before
    fail(new ApiError("NETWORK_ERROR", 0));
    await flushPromises();
    expect(isOpen()).toBe(false);
    expect(useToastStore().toasts).toHaveLength(1);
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
