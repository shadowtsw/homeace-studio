// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { h, reactive } from "vue";
import { createI18n } from "vue-i18n";

import FillValue from "@/components/blueprints/fill/FillValue.vue";
import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";
import { useEditorStore } from "@/stores/editorStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useSettingsStore } from "@/stores/settingsStore";
import type { DeviceWords, EntityOption } from "@/types/editor";

import RecipeView from "../RecipeView.vue";

vi.mock("@/services/editorService", async (original) => {
  const actual = await original<object>();

  return {
    ...actual,
    fetchCatalog: vi.fn<() => Promise<never>>(() => new Promise(() => {})),
    fetchDeviceWords: vi.fn<() => Promise<DeviceWords>>(() => Promise.resolve({})),
  };
});

/**
 * A place for own steps with steps as its default (0.17-Fund 15, C). The app hands RecipeView the
 * recipe of a draft in a store, a reactive object; the core copies with structuredClone, which
 * refuses a reactive one (lab 14.12.: the place's menu stayed empty, switching over did nothing).
 */
function recipeWithDefault(): Recipe {
  const place = {
    key: "taste_1_kurz",
    name: "Taste 1 kurz",
    description: "",
    selector: { kind: "action", options: {} },
    field: "slot",
    role: "optional",
    default: [{ event: "homeace_probe_a" }, { event: "homeace_probe_b" }],
    section: null,
  } as unknown as Ingredient;
  return reactive({
    domain: "automation",
    ingredients: [place],
    sections: [],
    flow: {
      triggers: [{ trigger: "event", event_type: "probe" }],
      conditions: [],
      actions: [{ sequence: { "!input": "taste_1_kurz" } }],
    },
  }) as unknown as Recipe;
}

describe("a place with steps as its default, from a reactive recipe (0.17-Fund 15)", () => {
  const errors: unknown[] = [];
  beforeEach(() => {
    setActivePinia(createPinia());
    errors.length = 0;
  });
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("says „Leer gelassen: …“ while filling in, without an error", async () => {
    const wrapper = mount(RecipeView, {
      props: {
        recipe: recipeWithDefault(),
        flowId: "blueprint:automation:homeace/taste.yaml",
        isTechnicalDetailsVisible: false,
        values: {},
        isFilling: true,
      },
      attachTo: document.body,
      global: {
        plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
        config: { errorHandler: (error) => errors.push(error) },
      },
    });
    await flushPromises();

    expect(errors).toEqual([]);
    expect(wrapper.text()).toContain("Leer gelassen: „");
  });
});

describe("a place's tile names its steps (0.17.3, owner 17.12.)", () => {
  const scripts: [string, string][] = [
    ["script.arbeitszimmer_mittel", "Script-Arbeitszimmer-Licht-Mittel"],
    ["script.flur_aus", "Flur aus"],
    ["script.kueche_an", "Küche an"],
  ];
  beforeEach(() => {
    setActivePinia(createPinia());
    useLookupsStore().entities = scripts.map(([entityId, name]) => ({
      entityId,
      name,
    })) as unknown as EntityOption[];
  });
  afterEach(() => {
    document.body.innerHTML = "";
  });

  /** The fill page: the tile's value line is a FillValue in the slot of RecipeView. */
  function tileOf(value: unknown) {
    const recipe = recipeWithDefault();
    const wrapper = mount(RecipeView, {
      props: {
        recipe,
        flowId: "fill:automation:homeace/taste.yaml",
        isTechnicalDetailsVisible: false,
        values: { taste_1_kurz: value },
        isFilling: true,
      },
      slots: {
        value: ({ ingredient }: { ingredient: Ingredient }) =>
          h(FillValue, { ingredient, value, names: {} }),
      },
      attachTo: document.body,
      global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
    });
    return wrapper.get(".fill-value__text");
  }
  const run = (entityId: string) => ({ action: entityId });

  it("shows the name of its one step instead of „1 eigener Schritt“", async () => {
    const tile = tileOf([run("script.arbeitszimmer_mittel")]);
    await flushPromises();
    expect(tile.text()).toContain("Script-Arbeitszimmer-Licht-Mittel");
    expect(tile.text()).not.toContain("eigener Schritt");
  });

  it("names the first of several and counts the rest; the hint names every one", async () => {
    const tile = tileOf(scripts.map(([entityId]) => run(entityId)));
    await flushPromises();
    expect(tile.text()).toMatch(/^„[^“]*Script-Arbeitszimmer-Licht-Mittel[^“]*“ und 2 weitere$/);
    const hint = tile.attributes("title") ?? "";
    for (const [, name] of scripts) expect(hint).toContain(name);
  });

  it("takes one step alone as HA does", async () => {
    const tile = tileOf(run("script.flur_aus"));
    await flushPromises();
    expect(tile.text()).toContain("Flur aus");
  });

  describe("a scene is named by its scene, as its row in the flow names it (Fund 90)", () => {
    /** As dropping a scene into a place makes it; HA calls the action „Aktivieren“. */
    const scene = { action: "scene.turn_on", target: { entity_id: "scene.terrasse_abend" } };
    beforeEach(() => {
      useLookupsStore().entities = [
        ...useLookupsStore().entities,
        { entityId: "scene.terrasse_abend", name: "Terrassen-Abend" } as unknown as EntityOption,
      ];
      const turnOn = {
        name: "Aktivieren",
        description: null,
        fields: {},
        target: { entity: [{ domain: ["scene"] }] },
      };
      // By the language of the settings, which a test takes from the browser
      useEditorStore().catalogs = {
        [useSettingsStore().locale]: {
          triggers: {},
          conditions: {},
          actions: { "scene.turn_on": turnOn },
        },
      };
    });

    it("shows the scene's name, not HA's word for the action", async () => {
      const tile = tileOf([scene]);
      await flushPromises();
      expect(tile.text()).toBe("„Terrassen-Abend“");
    });

    it("names it so among others and in the hint, also in HA's short form", async () => {
      const tile = tileOf([{ scene: "scene.terrasse_abend" }, run("script.flur_aus")]);
      await flushPromises();
      expect(tile.text()).toBe("„Terrassen-Abend“ und 1 weiterer");
      expect(tile.attributes("title")).toBe("„Terrassen-Abend“, „Flur aus“");
    });

    it("keeps HA's word while no scene is chosen", async () => {
      const tile = tileOf([{ action: "scene.turn_on" }]);
      await flushPromises();
      expect(tile.text()).toBe("„Aktivieren“");
    });
  });

  describe("an action with a target names it, as the app names targets (Fund 98)", () => {
    const lights: [string, string][] = [
      ["light.keller", "Licht Keller"],
      ["light.flur", "Licht Flur"],
      ["light.bad", "Licht Bad"],
      ["light.kueche", "Licht Küche"],
    ];
    beforeEach(() => {
      useLookupsStore().entities = [
        ...useLookupsStore().entities,
        ...lights.map(([entityId, name]) => ({ entityId, name }) as unknown as EntityOption),
      ];
      const turnOn = { name: "Einschalten", description: null, fields: {}, target: {} };
      useEditorStore().catalogs = {
        [useSettingsStore().locale]: {
          triggers: {},
          conditions: {},
          actions: { "light.turn_on": turnOn },
        },
      };
    });
    const turnOn = (target: unknown) => ({ action: "light.turn_on", target });

    it("one: „Einschalten · Licht Keller“", async () => {
      const tile = tileOf([turnOn({ entity_id: "light.keller" })]);
      await flushPromises();
      expect(tile.text()).toBe("„Einschalten · Licht Keller“");
    });

    it("several: two names and a count, every name in the hint", async () => {
      const tile = tileOf([turnOn({ entity_id: lights.map(([entityId]) => entityId) })]);
      await flushPromises();
      expect(tile.text()).toBe("„Einschalten · Licht Keller, Licht Flur + 2“");
      expect(tile.attributes("title")).toBe(
        "„Einschalten · Licht Keller, Licht Flur, Licht Bad, Licht Küche“",
      );
    });

    it("HA's all in the picker's words (Session 140, owner 22.12.)", async () => {
      const tile = tileOf([turnOn({ entity_id: "all" })]);
      await flushPromises();
      expect(tile.text()).toBe("„Einschalten · Alle Entitäten“");
    });

    it("a target in a formula keeps the action alone", async () => {
      const tile = tileOf([turnOn({ entity_id: "{{ states('input_text.lampe') }}" })]);
      await flushPromises();
      expect(tile.text()).toBe("„Einschalten“");
    });
  });
});
