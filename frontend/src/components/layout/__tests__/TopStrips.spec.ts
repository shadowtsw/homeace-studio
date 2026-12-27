// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { useEntriesStore } from "@/stores/entriesStore";
import { usePreferencesStore } from "@/stores/preferencesStore";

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
    usePreferencesStore().isNoLoginUnsafe = true;
    await nextTick();

    const strip = wrapper.get("[data-no-login-note]");
    expect(strip.text()).toBe("Ohne Anmeldung gestartet: nur für Tests auf diesem Rechner.");
    expect(strip.find("button").exists()).toBe(false);
  });

  it("keeps the load error with its retry button, also below the strip", async () => {
    const wrapper = setup();
    usePreferencesStore().isNoLoginUnsafe = true;
    useEntriesStore().hasLoadError = true;
    await nextTick();

    expect(wrapper.findAll(".top-strip")).toHaveLength(2);
    expect(wrapper.get(".studio-view__error").text()).toContain(de.errors.loadFailed);
    expect(wrapper.get(".studio-view__error button").text()).toBe(de.errors.retry);
  });
});
