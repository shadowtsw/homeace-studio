// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";

import BlueprintVersions from "../BlueprintVersions.vue";

const state = vi.hoisted(() => ({ isRebuilt: true }));

vi.mock("@/stores/blueprintVersionsStore", () => ({
  useBlueprintVersionsStore: () => ({
    readOf: () => ({
      status: "ok",
      view: {
        fileHash: "written",
        isTrimmedForSize: false,
        isRebuilt: state.isRebuilt,
        versions: [6, 7, 8, 9].map((number) => ({
          number,
          at: "2026-12-25T10:00:00Z",
          note: "",
          path: number === 9 ? "homeace/flur.yaml" : `homeace/flur_v${number}.yaml`,
          users: ["automation.flur"],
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

/** Fund 118: a history built from the frozen copies in HA says so, in the style of `trimmed`. */
describe("BlueprintVersions: a history built from the files in HA (0.17.3, Fund 118)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("says on top where the versions come from and that older ones are not known here", async () => {
    state.isRebuilt = true;
    const wrapper = setup();
    await flushPromises();

    const note = wrapper.find("[data-blueprint-rebuilt]");
    expect(note.text()).toBe(de.blueprints.versions.rebuilt);
    expect(note.classes()).toContain("blueprint-versions__trimmed");
    expect(wrapper.findAll("[data-blueprint-version]")).toHaveLength(4);
  });

  it("says nothing for a history kept in this app", async () => {
    state.isRebuilt = false;
    const wrapper = setup();
    await flushPromises();

    expect(wrapper.find("[data-blueprint-rebuilt]").exists()).toBe(false);
  });
});
