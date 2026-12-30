// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { useAuthStore } from "@/stores/authStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useSurroundingsStore } from "@/stores/surroundingsStore";

import TopStrips from "../TopStrips.vue";

function setup() {
  return mount(TopStrips, {
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
}

describe("TopStrips", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("shows nothing while all is well", () => {
    expect(setup().text()).toBe("");
  });

  it("says it runs without a login, for as long as it does, without a button", async () => {
    const wrapper = setup();
    useSurroundingsStore().isNoLoginUnsafe = true;
    await nextTick();

    const strip = wrapper.get("[data-no-login-note]");
    expect(strip.text()).toBe("Ohne Anmeldung gestartet: nur für Tests auf diesem Rechner.");
    expect(strip.find("button").exists()).toBe(false);
  });

  it("says in HomeAce's own container that HA is too old, without a button", async () => {
    const wrapper = setup();
    const outdatedHa = { version: "2025.7.4", minVersion: "2025.8.0" };
    const container = { haUrl: "http://nas:8123", dataFolder: "/config", outdatedHa };
    useSurroundingsStore().set({ place: "app", container });
    await nextTick();
    expect(wrapper.text()).toBe("");

    useSurroundingsStore().set({ place: "container", container });
    await nextTick();
    const strip = wrapper.get("[data-old-ha]");
    expect(strip.text()).toBe(
      "Home Assistant 2025.7.4 ist zu alt für HomeAce Studio, nötig ist mindestens 2025.8.0. Manches funktioniert deshalb nicht.",
    );
    expect(strip.find("button").exists()).toBe(false);
  });

  it("names both users while the first one's unsaved work stands here, with two ways on", async () => {
    const auth = useAuthStore();
    auth.mode = "session";
    auth.sessionState = "otherUser";
    auth.userName = "Tim";
    auth.otherUserName = "Anna";
    // The refused requests of the first user are no trouble with HA
    useEntriesStore().hasLoadError = true;
    const relogin = vi.spyOn(auth, "relogin").mockImplementation(() => undefined);
    const goOn = vi.spyOn(auth, "goOnAsOtherUser").mockImplementation(() => undefined);
    const wrapper = setup();

    expect(wrapper.findAll(".top-strip")).toHaveLength(1);
    const strip = wrapper.get("[data-other-user]");
    expect(strip.get("span:not(.mdi)").text()).toBe(
      "Jetzt ist Anna angemeldet. Die ungespeicherten Änderungen hier sind noch von Tim.",
    );
    const [again, discard] = strip.findAll("button");
    expect(again?.text()).toBe("Neu anmelden");
    expect(discard?.text()).toBe("Verwerfen und neu laden");

    await again?.trigger("click");
    expect(relogin).toHaveBeenCalledTimes(1);
    await discard?.trigger("click");
    expect(goOn).toHaveBeenCalledTimes(1);
  });

  it("names the refused HA_TOKEN in place of the load error, without a button", async () => {
    const auth = useAuthStore();
    auth.mode = "session";
    auth.sessionState = "tokenRefused";
    useEntriesStore().hasLoadError = true;
    const wrapper = setup();

    expect(wrapper.findAll(".top-strip")).toHaveLength(1);
    const strip = wrapper.get("[data-token-refused]");
    expect(strip.text()).toBe(
      "Home Assistant lehnt den Schlüssel HA_TOKEN ab. Prüfe ihn und starte HomeAce neu.",
    );
    expect(strip.find("button").exists()).toBe(false);
  });

  it("leaves the load error out while logged out, as after the restart the strip asks for", async () => {
    const auth = useAuthStore();
    auth.mode = "session";
    auth.sessionState = "tokenRefused";
    useEntriesStore().hasLoadError = true;
    const wrapper = setup();

    auth.sessionState = "loggedOut";
    await nextTick();
    expect(wrapper.findAll(".top-strip")).toHaveLength(0);

    auth.sessionState = "ok";
    await nextTick();
    expect(wrapper.find(".studio-view__error").exists()).toBe(true);
  });

  it("keeps the load error with its retry button, also below the strip", async () => {
    const wrapper = setup();
    useSurroundingsStore().isNoLoginUnsafe = true;
    useEntriesStore().hasLoadError = true;
    await nextTick();

    expect(wrapper.findAll(".top-strip")).toHaveLength(2);
    expect(wrapper.get(".studio-view__error").text()).toContain(de.errors.loadFailed);
    expect(wrapper.get(".studio-view__error button").text()).toBe(de.errors.retry);
  });
});
