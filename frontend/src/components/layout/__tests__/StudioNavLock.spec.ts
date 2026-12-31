// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { nextTick, ref } from "vue";
import { createI18n } from "vue-i18n";

import { CATEGORY_FILTER } from "@/constants/entries";
import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";
import { useBlueprintFillStore, type BlueprintFill } from "@/stores/blueprintFillStore";

import StudioNav from "../StudioNav.vue";

const ingredient = (key: string, name: string, kind: string, field: string) =>
  ({
    key,
    name,
    description: "",
    selector: { kind, options: {} },
    field,
    role: "optional",
    section: null,
    default: null,
  }) as unknown as Ingredient;

const recipe = {
  domain: "automation",
  ingredients: [
    ingredient("lamp", "Lampe", "entity", "thing"),
    ingredient("days", "Wochentage", "select", "select"),
  ],
  sections: [],
  flow: {},
} as unknown as Recipe;

function setup(marked: string | null) {
  useBlueprintFillStore().fill = {
    recipe,
    values: {},
    suggested: [],
    marked,
  } as unknown as BlueprintFill;
  const wrapper = mount(StudioNav, {
    attachTo: document.body,
    props: {
      data: {
        tree: ref([]),
        scopedEntries: ref([]),
        uncategorizedCount: ref(0),
        favoriteCount: ref(0),
        areaNav: ref([]),
        noAreaCount: ref(0),
      } as never,
      actions: { inlineRenamingPath: ref(null) } as never,
      create: {} as never,
      areaActions: {} as never,
      entityMove: {} as never,
    },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
  /** The first fixed row, "Alle". */
  const all = () => wrapper.get(".category-tree__special");
  return { wrapper, all };
}

beforeEach(() => {
  localStorage.clear();
  setActivePinia(createPinia());
  document.body.innerHTML = "";
});

describe("the navigation while filling in a blueprint (0.18, Fund 204)", () => {
  it("is locked with nothing marked: a click does nothing and says why", async () => {
    const { wrapper, all } = setup(null);
    expect(wrapper.find("[data-nav-locked]").exists()).toBe(true);
    expect(wrapper.find("[aria-disabled='true']").exists()).toBe(true);
    expect(wrapper.find("[data-blocked-reason]").exists()).toBe(false);

    await all().trigger("click");

    expect(wrapper.findComponent(StudioNav).emitted("select")).toBeUndefined();
    expect(wrapper.get("[data-blocked-reason]").text()).toBe("Klick zuerst eine Zutat an.");
  });

  it("names the marked ingredient that has no folders, also for Enter and Space", async () => {
    const { wrapper } = setup("days");
    const button = wrapper.get("[role='radio']");

    for (const key of ["Enter", " "]) await button.trigger("keydown", { key });

    expect(wrapper.get("[data-blocked-reason]").text()).toBe(
      "Für „Wochentage“ gibt es hier nichts einzugrenzen.",
    );
    expect(wrapper.emitted("select")).toBeUndefined();
  });

  it("works as always for an ingredient the navigation narrows, and after the marking", async () => {
    const { wrapper, all } = setup(null);
    const fill = useBlueprintFillStore().fill as BlueprintFill;
    await all().trigger("click");

    useBlueprintFillStore().fill = { ...fill, marked: "lamp" };
    await nextTick();
    expect(wrapper.find("[data-nav-locked]").exists()).toBe(false);
    expect(wrapper.find("[data-blocked-reason]").exists()).toBe(false);
    await all().trigger("click");

    expect(wrapper.emitted("select")).toEqual([[CATEGORY_FILTER.all]]);
  });
});
