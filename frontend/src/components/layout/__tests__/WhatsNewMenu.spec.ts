// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import { CATEGORY_FILTER } from "@/constants/entries";
import type { WhatsNewRelease } from "@/constants/whatsNew";
import de from "@/locales/de";
import { useStudioStore } from "@/stores/studioStore";
import { useWhatsNewStore } from "@/stores/whatsNewStore";

import WhatsNewMenu from "../WhatsNewMenu.vue";

// One old release, so the panel shows it whatever version the test build has (vi.mock is hoisted:
// everything it uses is made inside)
vi.mock("@/constants/whatsNew", async (importOriginal) => {
  const text = (value: string) => ({ de: value, en: value, fr: value, es: value, ru: value });
  const actual = await importOriginal<typeof import("@/constants/whatsNew")>();

  return {
    ...actual,
    WHATS_NEW: [
      {
        version: "0.14.0",
        items: [
          {
            icon: "mdi-floor-plan",
            title: text("Blueprints"),
            text: text("…"),
            show: "blueprints",
          },
        ],
      },
    ] satisfies WhatsNewRelease[],
  };
});

describe("WhatsNewMenu", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("'Zeigen' at a blueprint highlight opens the Blueprints page with no entry open", async () => {
    const wrapper = mount(WhatsNewMenu, {
      global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
      attachTo: document.body,
    });
    const whatsNew = useWhatsNewStore();
    const studio = useStudioStore();
    studio.selectEntry("automation.kitchen");
    whatsNew.open(true);
    await flushPromises();

    await wrapper.get(".whats-new__item .whats-new__show").trigger("click");
    await flushPromises();

    expect(studio.category).toBe(CATEGORY_FILTER.blueprints);
    expect(studio.selectedEntityId).toBeNull();
    expect(whatsNew.isOpen).toBe(false);
    wrapper.unmount();
  });
});
