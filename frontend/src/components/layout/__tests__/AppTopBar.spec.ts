// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";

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

  it("says Verbunden after a skipped event, and the tooltip says why", () => {
    const { status } = setup({ isLive: true, hasSkippedMessage: true });

    expect(status().text()).toBe("Verbunden · 0 Einträge");
    expect(status().attributes("title")).toBe(de.connection.skipped);
    expect(status().attributes("data-live-skipped")).toBe("");
  });
});
