// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { computed, defineComponent, ref } from "vue";
import { createI18n } from "vue-i18n";

import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";
import type { OwnDraft } from "@/stores/ownBlueprintStore";
import type { FixedPlace } from "@/utils/blueprints/ownPlaces";
import { placeMenu } from "@/composables/blueprints/placeMenu";

import {
  DRAG_KIND,
  DROP_READY,
  refusalKeyOf,
  type Drag,
} from "@/composables/dragDrop/useDragSession";

import { useRecipePlaces } from "../useRecipePlaces";
import type { TileWindow } from "../useTileWindow";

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
  const draft = { recipe, missing: [] } as unknown as OwnDraft;
  const Host = defineComponent({
    setup() {
      places = useRecipePlaces({
        draft: () => (isAuthoring ? draft : null),
        isAuthoring: computed(() => isAuthoring),
        byKey: computed(() => new Map(ingredients.map((item) => [item.key, item]))),
        fixedByPath: computed(() => new Map<string, FixedPlace>()),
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
  const wrapper = mount(Host, {
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
  return { wrapper, places, draft };
}

/** The tiles of one group as the card draws them: three in a row, 200 wide. */
function mountTiles(keys: string[], group = "settings:-") {
  const container = document.createElement("div");
  container.dataset.reorderGroup = group;
  keys.forEach((key, index) => {
    const tile = document.createElement("div");
    tile.dataset.tile = key;
    tile.getBoundingClientRect = () =>
      ({ left: index * 208, top: 0, right: index * 208 + 200, bottom: 60 }) as DOMRect;
    container.append(tile);
  });
  document.body.append(container);
  return container;
}

const keysOf = (draft: OwnDraft) => draft.recipe.ingredients.map((item) => item.key);
const dragOf = (id: string): Drag => ({
  kind: DRAG_KIND.place,
  id,
  ids: [id],
  look: { icon: null, fallback: "", tone: "", name: "" },
});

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

  describe("the order of the tiles (Fund 22)", () => {
    beforeEach(() => {
      // jsdom has no scrolling
      Element.prototype.scrollIntoView = () => undefined;
    });
    afterEach(() => document.body.replaceChildren());

    it("offers one tile forward or back only where there is room", () => {
      setup();
      mountTiles(["n", "s", "e"]);

      const idsOf = (id: string) => menu(id)?.items.map((item) => item.id);
      expect(idsOf("in:n")).toEqual(["fixed", "optional", "required", "back", "edit"]);
      expect(idsOf("in:s")).toEqual(["fixed", "optional", "required", "forward", "back", "edit"]);
      expect(idsOf("in:e")).toEqual(["fixed", "optional", "required", "forward", "edit"]);
    });

    it("has no such lines for a tile that stands alone in its group", () => {
      setup();
      mountTiles(["n"]);

      expect(menu("in:n")?.items.map((item) => item.id)).toEqual([
        "fixed",
        "optional",
        "required",
        "edit",
      ]);
    });

    it("moves the tile one place when a line is picked", () => {
      const { draft } = setup();
      mountTiles(["n", "s", "e"]);

      menu("in:n")?.onPick("back");
      expect(keysOf(draft)).toEqual(["s", "n", "e"]);
    });

    it("lets a dragged tile go to the place under the pointer, with a line, and drops it there", () => {
      const { places, draft } = setup();
      const container = mountTiles(["n", "s", "e"]);
      const zone = places.zoneOf("optional", "settings");
      const point = (x: number) => ({ element: container, zone: container, x, y: 30 });

      // Right of the last tile's middle: behind it
      const answer = zone.over(dragOf("in:n"), point(390));
      expect(answer).toMatchObject({ isOk: true, text: de.blueprints.own.order.sign });
      expect(places.line.value).toMatchObject({ top: 0, width: 3, height: 60 });
      zone.drop(dragOf("in:n"), point(390));

      expect(keysOf(draft)).toEqual(["s", "n", "e"]);
      expect(places.line.value).toBeNull();
    });

    it("says in grey that a tile stands there already, and has no line", () => {
      const { places, draft } = setup();
      const container = mountTiles(["n", "s", "e"]);
      const zone = places.zoneOf("optional", "settings");

      const answer = zone.over(dragOf("in:s"), {
        element: container,
        zone: container,
        x: 250,
        y: 30,
      });
      expect(answer).toMatchObject({ isOk: false, text: de.blueprints.own.order.same });
      expect(places.line.value).toBeNull();
      expect(keysOf(draft)).toEqual(["n", "s", "e"]);
    });

    it("refuses the other group of the same mode, and another section, in grey", () => {
      const { places } = setup();
      const settings = mountTiles(["n", "e"], "settings:-");
      const plug = mountTiles(["s"], "plug");
      const point = (element: HTMLElement) => ({ element, zone: element, x: 10, y: 30 });

      // A tile of the settings over the plug group: the same mode, so only the kind is in the way
      expect(places.zoneOf("optional", "plug").over(dragOf("in:n"), point(plug))).toMatchObject({
        isOk: false,
        text: de.blueprints.own.order.kind,
      });
      // ... and over another section of the settings
      const other = mountTiles(["x"], "settings:timing");
      expect(
        places.zoneOf("optional", "settings").over(dragOf("in:n"), point(other)),
      ).toMatchObject({
        isOk: false,
        text: de.blueprints.own.order.section,
      });
      expect(settings.isConnected).toBe(true);
    });

    it("still takes a tile in another group of its blueprint (it is refused only outside)", () => {
      const { places } = setup();
      mountTiles(["n", "e"], "settings:-");
      const zone = places.zoneOf("required");

      // The navigation refuses a tile by name; were that a rule for every place, this would be "no"
      expect(refusalKeyOf(DRAG_KIND.place)).toBeNull();
      expect(zone.ready(dragOf("in:n"))).toBe(DROP_READY.ok);
      expect(zone.over(dragOf("in:n"), { x: 10, y: 30 } as never)?.isOk).toBe(true);
      expect(places.zoneOf("optional", "settings").ready(dragOf("in:n"))).toBe(DROP_READY.ok);
    });

    it("lights its own group, and nothing when the tile stands alone", () => {
      const { places } = setup();
      mountTiles(["n", "e"], "settings:-");
      mountTiles(["s"], "plug");

      expect(places.zoneClass("optional", "settings")).toBe("");
    });
  });
});
