// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";
import { useBlueprintFillStore, type BlueprintFill } from "@/stores/blueprintFillStore";
import { useFillOutlineStore } from "@/stores/fillOutlineStore";
import { scrollToPlace } from "@/utils/scrollToPlace";

import FillIngredientList from "../FillIngredientList.vue";

vi.mock("@/utils/scrollToPlace", () => ({ scrollToPlace: vi.fn<() => void>() }));

const base = { description: "", section: null };
const lamp = {
  ...base,
  key: "lamp",
  name: "Lampe",
  selector: { kind: "entity", options: { filter: [{ domain: "light" }] } },
  field: "thing",
  role: "required",
  default: null,
} as unknown as Ingredient;
const delay = {
  ...base,
  key: "delay",
  name: "Wartezeit",
  selector: { kind: "number", options: {} },
  field: "number",
  role: "optional",
  default: 5,
} as unknown as Ingredient;
/** Shown only while `extra_on` is on; its default is off, so it starts hidden. */
const switchOn = {
  ...base,
  key: "extra_on",
  name: "Extra",
  selector: { kind: "boolean", options: {} },
  field: "boolean",
  role: "optional",
  default: false,
} as unknown as Ingredient;
const extra = {
  ...base,
  key: "extra",
  name: "Zusatz",
  selector: { kind: "number", options: {} },
  field: "number",
  role: "optional",
  default: 1,
  visible: { field: "extra_on", value: true },
} as unknown as Ingredient;

const recipeOf = (ingredients: Ingredient[]) =>
  ({ domain: "automation", ingredients, sections: [] }) as unknown as Recipe;

function setup({
  ingredients = [lamp, delay],
  values = {} as Record<string, unknown>,
  suggested = [] as string[],
} = {}) {
  const fillStore = useBlueprintFillStore();
  fillStore.fill = {
    target: { domain: "automation", path: "demo/light.yaml" },
    recipe: recipeOf(ingredients),
    blueprintName: "Licht",
    name: "Licht",
    icon: "",
    categoryPath: "",
    areaId: null,
    labelIds: [],
    isOn: true,
    values,
    suggested,
    marked: null,
  } as BlueprintFill;
  const wrapper = mount(FillIngredientList, {
    attachTo: document.body,
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
  return { wrapper, fillStore };
}

const rowOf = (wrapper: ReturnType<typeof setup>["wrapper"], key: string) =>
  wrapper.get(`[data-fill-ingredient="${key}"]`);

/** The card's tile and its input stand somewhere else on the page. */
function addTile(key: string): HTMLInputElement {
  document.body.insertAdjacentHTML(
    "beforeend",
    `<div data-tile="${key}"><input data-fill-input="${key}" /></div>`,
  );
  return document.querySelector<HTMLInputElement>(`[data-fill-input="${key}"]`) as HTMLInputElement;
}

function pretendTouchScreen(): void {
  window.matchMedia = ((query: string) => ({
    matches: query === "(pointer: coarse)",
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
}

describe("a click on a row of the ingredient list (review Fund 1)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.mocked(scrollToPlace).mockClear();
  });
  afterEach(() => {
    document.body.replaceChildren();
    Reflect.deleteProperty(window, "matchMedia");
  });

  it("brings the tile into view, but only when it is hidden", async () => {
    const { wrapper } = setup();
    addTile("delay");
    await rowOf(wrapper, "delay").trigger("click");
    await flushPromises();
    expect(scrollToPlace).toHaveBeenCalledTimes(1);
    const [tile, options] = vi.mocked(scrollToPlace).mock.calls[0] ?? [];
    expect((tile as HTMLElement).dataset.tile).toBe("delay");
    expect(options).toEqual({ isOnlyWhenHidden: true });
  });

  it("puts the cursor into a value typed in its tile", async () => {
    const { wrapper } = setup();
    const input = addTile("delay");
    await rowOf(wrapper, "delay").trigger("click");
    await flushPromises();
    expect(document.activeElement).toBe(input);
  });

  it("only scrolls for a thing: it is picked in the list, no cursor", async () => {
    const { wrapper } = setup();
    const input = addTile("lamp");
    await rowOf(wrapper, "lamp").trigger("click");
    await flushPromises();
    expect(scrollToPlace).toHaveBeenCalledTimes(1);
    expect(document.activeElement).not.toBe(input);
  });

  it("leaves the cursor out on a touch screen, or the keyboard would jump up", async () => {
    pretendTouchScreen();
    const { wrapper } = setup();
    const input = addTile("delay");
    await rowOf(wrapper, "delay").trigger("click");
    await flushPromises();
    expect(scrollToPlace).toHaveBeenCalledTimes(1);
    expect(document.activeElement).not.toBe(input);
  });
});

describe("how a row says what is missing, and what HomeAce suggested", () => {
  beforeEach(() => setActivePinia(createPinia()));
  afterEach(() => document.body.replaceChildren());

  it("is grey like the tile until the first 'In HA anlegen' outlined it", async () => {
    const { wrapper, fillStore } = setup();
    expect(rowOf(wrapper, "lamp").text()).toContain("fehlt noch");
    expect(wrapper.find(".fill-ingredients__sub--warn").exists()).toBe(false);
    expect(wrapper.find(".fill-ingredients__icon--warn").exists()).toBe(false);

    useFillOutlineStore().set(["lamp"]);
    await flushPromises();
    expect(rowOf(wrapper, "lamp").find(".fill-ingredients__sub--warn").exists()).toBe(true);
    expect(rowOf(wrapper, "lamp").find(".fill-ingredients__icon--warn").exists()).toBe(true);
    // The word and the circle stay either way
    expect(rowOf(wrapper, "lamp").find(".mdi-circle-outline").exists()).toBe(true);
  });

  it("says a suggestion in the tile's words under the value", () => {
    const { wrapper } = setup({ values: { delay: 10 }, suggested: ["delay"] });
    expect(rowOf(wrapper, "delay").text()).toContain(
      "10 · Vorschlag: das einzige Passende im Zuhause",
    );
  });

  it("says nothing extra for a value the user set", () => {
    const { wrapper } = setup({ values: { delay: 10 } });
    expect(rowOf(wrapper, "delay").text()).not.toContain("Vorschlag");
  });
});

describe("a blueprint with nothing to fill in (review Fund 7)", () => {
  beforeEach(() => setActivePinia(createPinia()));
  afterEach(() => document.body.replaceChildren());

  it("says so when it has no inputs at all", () => {
    const { wrapper } = setup({ ingredients: [] });
    expect(wrapper.text()).toBe("Diese Blueprint hat nichts zum Ausfüllen.");
  });

  it("leaves an input out of the list while HA hides it, and shows it when its switch is on", async () => {
    const { wrapper, fillStore } = setup({ ingredients: [switchOn, extra], values: {} });
    expect(wrapper.find("[data-fill-ingredient=extra_on]").exists()).toBe(true);
    expect(wrapper.find("[data-fill-ingredient=extra]").exists()).toBe(false);
    expect(wrapper.text()).not.toContain("nichts zum Ausfüllen");

    fillStore.setValue("extra_on", true);
    await flushPromises();
    expect(wrapper.find("[data-fill-ingredient=extra]").exists()).toBe(true);
  });

  it("says it for a blueprint whose only input is hidden", () => {
    // `extra` hangs on a switch that is not part of the blueprint: never on, always hidden
    const { wrapper } = setup({ ingredients: [extra] });
    expect(wrapper.text()).toBe("Gerade ist nichts zum Ausfüllen sichtbar.");
  });
});
