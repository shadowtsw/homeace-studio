// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import type { Recipe } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";
import { fetchOwnVersion, type OwnVersionsView } from "@/services/blueprintsService";

import BlueprintVersionDialog from "../BlueprintVersionDialog.vue";

vi.mock("@/services/blueprintsService", async (original) => {
  const actual = await original<typeof import("@/services/blueprintsService")>();
  return { ...actual, fetchOwnVersion: vi.fn<typeof actual.fetchOwnVersion>() };
});

/** A recipe whose description tells the versions apart. */
const recipe = (description: string) =>
  ({
    domain: "automation",
    name: "Flur",
    description,
    author: "",
    sourceUrl: "",
    ingredients: [],
    sections: [],
    flow: { triggers: [], conditions: [], actions: [{ delay: description }] },
  }) as unknown as Recipe;

const target = { domain: "automation", path: "homeace/flur.yaml" } as const;
const row = (number: number) => ({
  number,
  at: "2026-12-20T10:00:00Z",
  note: "",
  path: "homeace/flur.yaml",
  users: [],
});
const view: OwnVersionsView = {
  ...target,
  versions: [row(1), row(2)],
  isTrimmedForSize: false,
  fileHash: "written",
};

function setup(number: number, outsideRecipe: Recipe | null = null) {
  vi.mocked(fetchOwnVersion).mockImplementation((_ref, wanted) =>
    Promise.resolve(recipe(`00:0${wanted}:00`)),
  );
  return mount(BlueprintVersionDialog, {
    props: { target, name: "Flur", view, number, canRestore: true, outsideRecipe },
    global: {
      plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
      stubs: { teleport: true },
    },
  });
}

const restoreButton = (wrapper: ReturnType<typeof setup>) =>
  wrapper.get("[data-blueprint-version-restore]");

describe("BlueprintVersionDialog: the file changed outside HomeAce (0.17.3, Fund 96)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("the newest version against itself: „Gleich wie jetzt“, nothing to bring back", async () => {
    const wrapper = setup(2);
    await flushPromises();

    expect(restoreButton(wrapper).attributes("disabled")).toBeDefined();
    expect(wrapper.find("[data-blueprint-version-outside]").exists()).toBe(false);
  });

  it("changed outside: „Jetzt“ is the file, the newest can be brought back, the line says so", async () => {
    const wrapper = setup(2, recipe("00:09:00"));
    await flushPromises();

    expect(wrapper.find(".version-dialog__right").text()).toContain("außerhalb von HomeAce");
    expect(restoreButton(wrapper).attributes("disabled")).toBeUndefined();
    expect(wrapper.get("[data-blueprint-version-outside]").text()).toBe(
      "Die Datei wurde außerhalb von HomeAce geändert. Zurückholen setzt sie auf Version 2.",
    );
    await restoreButton(wrapper).trigger("click");
    expect(wrapper.emitted("restore")).toEqual([[{ number: 2, recipe: recipe("00:02:00") }]]);
  });

  it("changed outside to what a version holds: nothing to bring back, no line", async () => {
    const wrapper = setup(2, recipe("00:02:00"));
    await flushPromises();

    expect(restoreButton(wrapper).attributes("disabled")).toBeDefined();
    expect(wrapper.find("[data-blueprint-version-outside]").exists()).toBe(false);
  });

  it("an older version is compared with the file too", async () => {
    const wrapper = setup(1, recipe("00:01:00"));
    await flushPromises();

    expect(restoreButton(wrapper).attributes("disabled")).toBeDefined();
  });
});

describe("BlueprintVersionDialog: a version whose time is not known (0.17.3, Fund 119)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  /** Version 1 built from a file in HA, version 2 saved in this app. */
  function setupBuilt(number: number) {
    vi.mocked(fetchOwnVersion).mockImplementation((_ref, wanted) =>
      Promise.resolve(recipe(`00:0${wanted}:00`)),
    );
    const built = { ...view, versions: [{ ...row(1), isTimeUnknown: true as const }, row(2)] };
    return mount(BlueprintVersionDialog, {
      props: { target, name: "Flur", view: built, number, canRestore: true },
      global: {
        plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
        stubs: { teleport: true },
      },
    });
  }

  it("says „Zeit unbekannt“ in the head and on the left side instead of a time", async () => {
    const wrapper = setupBuilt(1);
    await flushPromises();

    expect(wrapper.get(".version-dialog__head p").text()).toBe("Flur · Zeit unbekannt");
    expect(wrapper.get(".version-dialog__sides > div").text()).toBe("Version 1 · Zeit unbekannt");
    for (const place of [".version-dialog__head p", ".version-dialog__sides > div"]) {
      expect(wrapper.get(`${place} [title]`).attributes("title")).toBe(
        de.blueprints.versions.timeUnknownFile,
      );
    }
  });

  it("a version saved here keeps its time", async () => {
    const wrapper = setupBuilt(2);
    await flushPromises();

    const head = wrapper.get(".version-dialog__head p").text();
    expect(head).not.toContain("Zeit unbekannt");
    expect(head).toMatch(/^Flur · .*\d{1,2}:\d{2}/);
  });
});
