// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import { russianPluralRule } from "@/i18n/pluralRules";
import de from "@/locales/de";
import en from "@/locales/en";
import ru from "@/locales/ru";

import BlueprintVersions from "../BlueprintVersions.vue";

const state = vi.hoisted(() => ({ foreign: [] as { number: number; path: string }[] }));

vi.mock("@/stores/blueprintVersionsStore", () => ({
  useBlueprintVersionsStore: () => ({
    readOf: () => ({
      status: "ok",
      view: {
        fileHash: "written",
        isTrimmedForSize: false,
        isRebuilt: false,
        foreignCopies: state.foreign,
        versions: [1, 2, 3].map((number) => ({
          number,
          at: "2026-12-25T10:00:00Z",
          note: "",
          path: number === 3 ? "homeace/bad.yaml" : null,
          users: [],
        })),
      },
    }),
    removeCopies: vi.fn<() => Promise<void>>(),
  }),
}));
vi.mock("@/stores/blueprintsStore", () => ({
  useBlueprintsStore: () => ({
    read: vi.fn<() => Promise<void>>(),
    readOf: () => ({
      status: "ok",
      view: { fileHash: "written", checked: { isOk: true, recipe: {} } },
    }),
  }),
}));

const copies = (...numbers: number[]) =>
  numbers.map((number) => ({ number, path: `homeace/bad_v${number}.yaml` }));

async function noteIn(locale: "de" | "en" | "ru") {
  const i18n = createI18n({
    legacy: false,
    locale,
    messages: { de, en, ru },
    pluralRules: { ru: russianPluralRule },
  });
  const wrapper = mount(BlueprintVersions, {
    props: { target: { domain: "automation", path: "homeace/bad.yaml" } },
    global: { plugins: [i18n] },
  });
  await flushPromises();
  return wrapper;
}

/**
 * Counter-review of Fund 118, finding 4: copies another app froze under a blueprint with real saves
 * here fold out of the list; the tab "Versionen" names them, read only.
 */
describe("BlueprintVersions: frozen copies of another installation (0.17.3, Fund 118)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("names one version, two and many, in the style of `trimmed`, with no button", async () => {
    const cases: [number[], string][] = [
      [[6], "In Home Assistant liegt außerdem Version 6 dieser Blueprint"],
      [[6, 7], "In Home Assistant liegen außerdem die Versionen 6 und 7 dieser Blueprint"],
      [[5, 6, 7], "In Home Assistant liegen außerdem die Versionen 5, 6 und 7 dieser Blueprint"],
    ];
    for (const [numbers, start] of cases) {
      state.foreign = copies(...numbers);
      const wrapper = await noteIn("de");

      const note = wrapper.get("[data-blueprint-foreign]");
      expect(note.text().startsWith(start)).toBe(true);
      expect(note.text()).toContain("(z. B. Preview)");
      expect(note.classes()).toContain("blueprint-versions__trimmed");
      expect(note.find("button").exists()).toBe(false);
      wrapper.unmount();
    }
  });

  it("names a number once for two files of it, in English and Russian forms too", async () => {
    state.foreign = [...copies(6), { number: 6, path: "homeace/bad_v6_2.yaml" }];
    const one = await noteIn("en");
    expect(one.get("[data-blueprint-foreign]").text()).toMatch(
      /^Home Assistant also holds version 6 of this blueprint .* It cannot be opened here;/,
    );
    one.unmount();

    // 21 copies: still the plural, never the Russian form of 21 ("версия")
    state.foreign = copies(...Array.from({ length: 21 }, (_, index) => index + 1));
    const many = await noteIn("ru");
    const text = many.get("[data-blueprint-foreign]").text();
    expect(text.startsWith("В Home Assistant есть также версии 1, 2, 3,")).toBe(true);
    expect(text).toContain("Здесь их нельзя открыть");
  });

  it("says nothing when the history here holds every copy", async () => {
    state.foreign = [];
    const wrapper = await noteIn("de");

    expect(wrapper.find("[data-blueprint-foreign]").exists()).toBe(false);
  });
});
