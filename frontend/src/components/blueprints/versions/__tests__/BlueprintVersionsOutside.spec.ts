// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";

import BlueprintVersions from "../BlueprintVersions.vue";

const files = vi.hoisted(() => ({ now: "written", read: vi.fn<() => Promise<void>>() }));

vi.mock("@/stores/blueprintVersionsStore", () => ({
  useBlueprintVersionsStore: () => ({
    readOf: () => ({
      status: "ok",
      view: {
        fileHash: "written",
        isTrimmedForSize: false,
        versions: [1, 2, 3].map((number) => ({
          number,
          at: "2026-12-20T10:00:00Z",
          note: "",
          path: "homeace/flur.yaml",
          users: [],
          source: "homeace",
        })),
      },
    }),
    removeCopies: vi.fn<() => Promise<void>>(),
  }),
}));
vi.mock("@/stores/blueprintsStore", () => ({
  useBlueprintsStore: () => ({
    read: files.read,
    readOf: () => ({
      status: "ok",
      view: { fileHash: files.now, checked: { isOk: true, recipe: {} } },
    }),
  }),
}));

function setup() {
  return mount(BlueprintVersions, {
    props: { target: { domain: "automation", path: "homeace/flur.yaml" } },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
}

/** Fund 96: the newest version kept "= jetzt" although the file was changed outside HomeAce. */
describe("BlueprintVersions: the file changed outside HomeAce (0.17.3, Fund 96)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    files.read.mockReset().mockResolvedValue();
  });

  it("drops „= jetzt“ and says so on top; the file is read again on opening the tab", async () => {
    files.now = "changed in the File Editor";
    const wrapper = setup();
    await flushPromises();

    expect(wrapper.text()).not.toContain("= jetzt");
    expect(wrapper.find("[data-blueprint-outside]").text()).toBe(
      "Die Datei wurde außerhalb von HomeAce geändert.",
    );
    expect(files.read).toHaveBeenCalledWith(
      { domain: "automation", path: "homeace/flur.yaml" },
      { force: true },
    );
  });

  it("as HomeAce wrote it: the newest version is „= jetzt“, nothing else is said", async () => {
    files.now = "written";
    const wrapper = setup();
    await flushPromises();

    expect(wrapper.find('[data-blueprint-version="3"]').text()).toContain("= jetzt");
    expect(wrapper.find("[data-blueprint-outside]").exists()).toBe(false);
  });
});
