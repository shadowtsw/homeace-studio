// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { computed, defineComponent, ref } from "vue";
import { createI18n } from "vue-i18n";

import type { Ingredient, Recipe } from "@/core/blueprints/recipe";
import de from "@/locales/de";
import type { OwnDraft } from "@/stores/ownBlueprintStore";
import type { FixedPlace } from "@/utils/blueprints/ownPlaces";
import { placeMenu } from "@/utils/blueprints/placeMenu";

import { useRecipePlaces, type TileWindow } from "../useRecipePlaces";

const ingredient = (key: string, kind: string, field = kind) =>
  ({
    key,
    name: `Name ${key}`,
    description: "",
    selector: { kind, options: {} },
    field,
    role: "optional",
    section: null,
  }) as unknown as Ingredient;

const ingredients = [
  ingredient("n", "number"),
  ingredient("s", "object", "slot"),
  ingredient("e", "entity"),
];
const recipe = { ingredients, sections: [], flow: {} } as unknown as Recipe;

function setup({ isAuthoring = true } = {}) {
  let places!: ReturnType<typeof useRecipePlaces>;
  const Host = defineComponent({
    setup() {
      places = useRecipePlaces({
        draft: () => (isAuthoring ? ({ recipe, missing: [] } as unknown as OwnDraft) : null),
        isAuthoring: computed(() => isAuthoring),
        byKey: computed(() => new Map(ingredients.map((item) => [item.key, item]))),
        fixedByPath: computed(() => new Map<string, FixedPlace>()),
        marked: ref<string | null>(null),
        markedFixed: ref<string | null>(null),
        tileWindow: ref<TileWindow | null>(null),
        openWindowAt: () => undefined,
        isFixedMissing: () => false,
      });
      return () => null;
    },
  });
  const wrapper = mount(Host, {
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
  return { wrapper, places };
}

const menu = (id: string) => placeMenu.value?.(id) ?? null;
const line = (id: string, mode: string) => menu(id)?.items.find((item) => item.id === mode);

describe("useRecipePlaces", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("offers the context menu of a place while an own blueprint is edited, until unmount", () => {
    const { wrapper } = setup();
    expect(menu("in:n")?.title).toBe("Name n");
    wrapper.unmount();
    expect(placeMenu.value).toBeNull();
  });

  it("marks the mode now and keeps the others open", () => {
    setup();
    expect(line("in:n", "optional")?.icon).toBe("mdi-check");
    expect(line("in:n", "fixed")?.isDisabled).toBe(false);
    expect(line("in:n", "required")?.isDisabled).toBe(false);
  });

  it("says in plain words why a place cannot change", () => {
    setup();
    expect(line("in:s", "fixed")?.sub).toBe(de.blueprints.own.lockSlot);
    expect(line("in:e", "fixed")?.sub).toBe(de.blueprints.own.lockThing);
    expect(line("in:e", "required")?.isDisabled).toBe(false);
  });

  it("has no menu for a place that is gone, nor while only looking", () => {
    const { wrapper } = setup();
    expect(menu("in:gone")).toBeNull();
    wrapper.unmount();
    setup({ isAuthoring: false });
    expect(menu("in:n")).toBeNull();
  });

  it("gives a tile its menu and a quiet group without a drag", () => {
    const { places } = setup();
    expect(places.tileAttrs("in:n")["data-ctx"]).toBe("place:in:n");
    expect(places.zoneClass("fixed")).toBe("");
  });
});
