// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { computed, defineComponent, ref } from "vue";
import { createI18n } from "vue-i18n";

import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";
import type { OwnDraft } from "@/stores/ownBlueprintStore";
import type { FixedPlace } from "@/utils/blueprints/ownPlaces";
import { placeMenu } from "@/composables/blueprints/placeMenu";

import IngredientWindow from "@/components/blueprints/recipe/IngredientWindow.vue";

import { useRecipePlaces } from "../useRecipePlaces";
import type { TileWindow } from "../useTileWindow";

/** Brightness was one ingredient at two places, made fixed; then one place got 60. */
function draftWith(second: number): OwnDraft {
  const recipe = {
    ingredients: [],
    sections: [],
    flow: {
      actions: [
        { action: "light.turn_on", data: { brightness_pct: 45 } },
        { action: "light.turn_on", data: { brightness_pct: second } },
      ],
    },
  } as unknown as Recipe;
  const brightness = {
    key: "helligkeit",
    name: "Helligkeit",
    selector: { kind: "number", options: {} },
  } as unknown as Ingredient;
  return {
    recipe,
    missing: [],
    was: {
      helligkeit: {
        ingredient: brightness,
        paths: ["actions.0.data.brightness_pct", "actions.1.data.brightness_pct"],
      },
    },
  } as unknown as OwnDraft;
}

const fixedAt = (path: string) =>
  ({ path, blockId: path.split(".").slice(0, 2).join("."), title: "Helligkeit" }) as FixedPlace;

function setup(draft: OwnDraft) {
  const fixed = new Map(
    ["actions.0.data.brightness_pct", "actions.1.data.brightness_pct"].map((path) => [
      path,
      fixedAt(path),
    ]),
  );
  const Host = defineComponent({
    setup() {
      useRecipePlaces({
        draft: () => draft,
        isAuthoring: computed(() => true),
        byKey: computed(() => new Map<string, Ingredient>()),
        fixedByPath: computed(() => fixed),
        marked: ref<string | null>(null),
        markedFixed: ref<string | null>(null),
        tileWindow: ref<TileWindow | null>(null),
        openWindowAt: () => undefined,
        showTileAt: () => undefined,
        isFixedMissing: () => false,
      });
      return () => null;
    },
  });
  mount(Host, {
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
}

const line = (id: string, mode: string) =>
  placeMenu.value?.(id)?.items.find((item) => item.id === mode);

describe("Fest back to an ingredient says why it cannot (review 16.12., finding 15)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("the menu greys Optional and Pflicht with the reason when the places differ by now", () => {
    setup(draftWith(60));
    const id = "fx:actions.0.data.brightness_pct";
    for (const mode of ["optional", "required"]) {
      expect(line(id, mode)?.isDisabled).toBe(true);
      expect(line(id, mode)?.sub).toBe(de.blueprints.own.lockDifferent);
    }
  });

  it("the same values: both stay open", () => {
    setup(draftWith(45));
    expect(line("fx:actions.1.data.brightness_pct", "optional")?.isDisabled).toBe(false);
    expect(line("fx:actions.1.data.brightness_pct", "required")?.isDisabled).toBe(false);
  });

  it("the window greys them too, its hint line names the reason", () => {
    const wrapper = mount(IngredientWindow, {
      props: {
        recipe: draftWith(60).recipe,
        ingredient: null,
        fixed: fixedAt("actions.0.data.brightness_pct"),
        anchor: document.body,
        placeCount: 1,
        placeIndex: 0,
        isTechnicalDetailsVisible: false,
        isAuthoring: true,
        isOpenLocked: true,
      },
      global: {
        plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
        stubs: { FillValue: true },
      },
    });
    const panel = document.querySelector("[data-ingredient-window]");
    expect(panel?.textContent).toContain(de.blueprints.own.lockDifferent);
    const titled = panel?.querySelectorAll(`[title="${de.blueprints.own.lockDifferent}"]`);
    expect(titled).toHaveLength(2);
    wrapper.unmount();
  });
});
