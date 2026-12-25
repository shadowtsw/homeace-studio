// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reactive } from "vue";
import { createI18n } from "vue-i18n";

import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";
import type { DeviceWords } from "@/types/editor";
import { isEndlessLoopPlace } from "@/utils/blueprints/endlessLoop";

import RecipeView from "../RecipeView.vue";

vi.mock("@/services/editorService", async (original) => ({
  ...(await original<object>()),
  fetchCatalog: vi.fn<() => Promise<never>>(() => new Promise(() => {})),
  fetchDeviceWords: vi.fn<() => Promise<DeviceWords>>(() => Promise.resolve({})),
}));

const place = (key: string, extra: Partial<Ingredient> = {}): Ingredient =>
  ({
    key,
    name: key === "solange" ? "Solange" : "Bis",
    description: "",
    selector: { kind: "condition", options: {} },
    field: "slot",
    role: "optional",
    default: [],
    section: null,
    ...extra,
  }) as Ingredient;

/** "Wiederholen, solange" and "Wiederholen bis", each with a place for own conditions. */
const recipe = (extra: Partial<Ingredient> = {}): Recipe =>
  reactive({
    domain: "automation",
    name: "Schleife",
    ingredients: [place("solange", extra), place("bis")],
    sections: [],
    flow: {
      triggers: [{ trigger: "event", event_type: "probe" }],
      conditions: [],
      actions: [
        { repeat: { while: { "!input": "solange" }, sequence: [{ delay: 1 }] } },
        { repeat: { until: { "!input": "bis" }, sequence: [{ delay: 1 }] } },
      ],
    },
  }) as unknown as Recipe;

// Owner 22.12. (Session 144 Punkt 8): HA ends the whole run, the steps after the loop never run
const ENDLESS =
  "Ohne Bedingung: Home Assistant wiederholt 10.000-mal und bricht den Durchlauf dann ab.";

function setup(shown: Recipe, values: Record<string, unknown>) {
  return mount(RecipeView, {
    props: {
      recipe: shown,
      flowId: "blueprint:automation:homeace/schleife.yaml",
      isTechnicalDetailsVisible: false,
      values,
      isFilling: true,
    },
    attachTo: document.body,
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
}
const tileText = (wrapper: ReturnType<typeof setup>, key: string) =>
  wrapper.find(`[data-tile="${key}"]`).text();

describe("a place that leaves „Wiederholen, solange“ without a condition (0.17.3, Fund 85 d)", () => {
  beforeEach(() => setActivePinia(createPinia()));
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("says on its tile when HA stops; „bis“ without one runs once and says nothing", () => {
    const wrapper = setup(recipe(), {});

    expect(tileText(wrapper, "solange")).toContain(ENDLESS);
    expect(tileText(wrapper, "bis")).not.toContain(ENDLESS);
  });

  it("the line is a warning with the triangle, but no wrong value: no warning frame (finding 8)", () => {
    const tile = setup(recipe(), {}).get('[data-tile="solange"]');

    expect(tile.find(".recipe-tile__desc--warn .mdi-alert-outline").exists()).toBe(true);
    expect(tile.classes()).not.toContain("recipe-tile--wrong");
    expect(tile.classes()).not.toContain("recipe-tile--missing");
  });

  it("says nothing once a condition is there, by the value or by the default", () => {
    const condition = [{ condition: "state", entity_id: "light.x", state: "on" }];
    expect(tileText(setup(recipe(), { solange: condition }), "solange")).not.toContain(ENDLESS);
    expect(tileText(setup(recipe({ default: condition }), {}), "solange")).not.toContain(ENDLESS);
  });

  it("an empty value wins over a default; a required place is said as missing instead", () => {
    const condition = [{ condition: "state", entity_id: "light.x", state: "on" }];
    const shown = recipe({ default: condition });
    const [solange] = shown.ingredients;
    if (!solange) throw new Error("no place");
    expect(isEndlessLoopPlace({ recipe: shown, ingredient: solange, value: [] })).toBe(true);
    const required = { ...solange, role: "required" } as Ingredient;
    expect(isEndlessLoopPlace({ recipe: shown, ingredient: required, value: [] })).toBe(false);
  });
});
