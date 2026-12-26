// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";

import BlueprintVersions from "../BlueprintVersions.vue";

/** 6 to 8 built from the copies, 9 the main file at building, 10 (when there) saved in this app. */
const state = vi.hoisted(() => ({ newest: 10, outside: 0 }));

vi.mock("@/stores/blueprintVersionsStore", () => ({
  useBlueprintVersionsStore: () => ({
    readOf: () => ({
      status: "ok",
      view: {
        fileHash: "written",
        isTrimmedForSize: false,
        isRebuilt: true,
        versions: [6, 7, 8, 9, 10]
          .filter((number) => number <= state.newest)
          .map((number) => ({
            number,
            at: "2026-12-20T10:00:00Z",
            note: "",
            path: number === state.newest ? "homeace/flur.yaml" : `homeace/flur_v${number}.yaml`,
            users: ["automation.flur"],
            ...(number < 10 ? { isTimeUnknown: true } : {}),
            ...(number === state.outside ? { source: "outside" } : {}),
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

function setup() {
  return mount(BlueprintVersions, {
    props: { target: { domain: "automation", path: "homeace/flur.yaml" } },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
}

const whenOf = (wrapper: ReturnType<typeof setup>, number: number) =>
  wrapper.get(`[data-blueprint-version="${number}"] .version-row__when`).text();

/** Fund 119: the time of a version built from a file in HA is not known, so none is shown. */
describe("BlueprintVersions: versions whose time is not known (0.17.3, Fund 119)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("shows „Zeit unbekannt“ for a built version and the time for one saved here", async () => {
    state.newest = 10;
    const wrapper = setup();
    await flushPromises();

    for (const number of [6, 7, 8, 9]) {
      expect(whenOf(wrapper, number)).toBe(`Version ${number} · Zeit unbekannt`);
    }
    const saved = whenOf(wrapper, 10);
    expect(saved).not.toContain("Zeit unbekannt");
    expect(saved).toMatch(/^Version 10 · .*\d{1,2}:\d{2}/);
  });

  it("says on the words why there is no time: a file, or a change outside", async () => {
    state.newest = 10;
    state.outside = 7;
    const wrapper = setup();
    await flushPromises();

    const hintOf = (number: number) =>
      wrapper
        .get(`[data-blueprint-version="${number}"] .version-row__when [title]`)
        .attributes("title");
    expect(hintOf(6)).toBe(de.blueprints.versions.timeUnknownFile);
    expect(hintOf(7)).toBe(de.blueprints.versions.timeUnknownOutside);
    expect(wrapper.find('[data-blueprint-version="10"] .version-row__when [title]').exists()).toBe(
      false,
    );
    state.outside = 0;
  });

  it("the newest built version too, with its tag „jetzt“", async () => {
    state.newest = 9;
    const wrapper = setup();
    await flushPromises();

    const newest = wrapper.get('[data-blueprint-version="9"] .version-row__when');
    expect(newest.text()).toContain("Version 9 · Zeit unbekannt");
    expect(newest.find(".version-row__now").text()).toBe(de.versions.isNow);
  });
});
