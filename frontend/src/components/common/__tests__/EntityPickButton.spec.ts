// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { useLookupsStore } from "@/stores/lookupsStore";

import EntityPickButton from "../EntityPickButton.vue";

/** A wheel turn on the page behind; true when nothing stopped it. */
const wheelOnPage = (): boolean =>
  document.body.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true }));

describe("EntityPickButton (0.17 #7, find 6)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("holds the page still only while the picker is open; its own list still scrolls", async () => {
    vi.spyOn(useLookupsStore(), "loadEntities").mockResolvedValue();
    const wrapper = mount(EntityPickButton, {
      props: {
        label: "Helfer / Entität wählen",
        title: "Helfer oder Entität",
        selected: [],
        domains: [],
        isTechnicalDetailsVisible: false,
      },
      attachTo: document.body,
      global: {
        plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
        stubs: { EntityPicker: true },
      },
    });

    expect(wheelOnPage()).toBe(true);

    await wrapper.get("button.btn").trigger("click");
    const panel = wrapper.get(".entity-pick__panel");
    expect(panel.attributes("data-own-scroll")).toBeDefined();
    expect(wheelOnPage()).toBe(false);
    expect(
      panel.element.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true })),
    ).toBe(true);

    await wrapper.get("button.btn").trigger("click");
    expect(wheelOnPage()).toBe(true);
    wrapper.unmount();
  });
});

describe("EntityPickButton at a limit (0.17.0, Fund 19)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("stays shut, dimmed, and a click says why", async () => {
    const wrapper = mount(EntityPickButton, {
      props: {
        label: "Mitglied",
        title: "Mitglied wählen",
        selected: [],
        domains: [],
        isTechnicalDetailsVisible: false,
        blockedBy: "Höchstens 500 Mitglieder. Nimm eines heraus, um ein anderes aufzunehmen.",
      },
      global: {
        plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
        stubs: { EntityPicker: true },
      },
    });
    const button = wrapper.get("button.btn");
    expect(button.classes()).toContain("btn--dimmed");
    expect(button.attributes("aria-disabled")).toBe("true");

    await button.trigger("click");

    expect(wrapper.find(".entity-pick__panel").exists()).toBe(false);
    expect(wrapper.get("[data-blocked-reason]").text()).toBe(
      "Höchstens 500 Mitglieder. Nimm eines heraus, um ein anderes aufzunehmen.",
    );
  });
});
