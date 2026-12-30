// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";
import { useBlueprintFillStore, type BlueprintFill } from "@/stores/blueprintFillStore";

import BlueprintFillList from "../BlueprintFillList.vue";
import FillValue from "../FillValue.vue";

const plugins = () => [createI18n({ legacy: false, locale: "de", messages: { de } })];
const days = (more: Record<string, unknown> = {}): Ingredient => ({
  key: "days",
  name: "Tage",
  description: "",
  selector: {
    kind: "select",
    options: {
      multiple: true,
      options: [
        { value: "mon", label: "Montag" },
        { value: "tue", label: "Dienstag" },
        { value: "wed", label: "Mittwoch" },
      ],
      ...more,
    },
  },
  field: "select",
  role: "optional",
  section: null,
  default: ["mon"],
});

function setup(value?: unknown, ingredient = days()) {
  const recipe = { domain: "automation", ingredients: [ingredient], sections: [], flow: {} };
  const store = useBlueprintFillStore();
  store.fill = {
    target: { domain: "automation", path: "demo/days.yaml" },
    recipe: recipe as unknown as Recipe,
    name: "Tage",
    values: value === undefined ? {} : { days: value },
    suggested: [],
    marked: "days",
  } as unknown as BlueprintFill;
  const wrapper = mount(BlueprintFillList, { global: { plugins: plugins() } });
  const ticked = () =>
    wrapper
      .findAll('[data-fill-option][aria-pressed="true"]')
      .map((row) => row.attributes("data-fill-option"));
  const click = (key: string) => wrapper.get(`[data-fill-option="${key}"]`).trigger("click");
  return { wrapper, ticked, click, valueNow: () => store.fill?.values };
}

/** The tile's value line. */
const tileOf = (value?: unknown) =>
  mount(FillValue, {
    props: { ingredient: days(), value, names: {} },
    global: { plugins: plugins() },
  })
    .get(".fill-value__text")
    .text();

describe("a choice of several in the list column (0.18, Fund 176)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("ticks the default, and a click adds one", async () => {
    const { ticked, click, valueNow } = setup();
    expect(ticked()).toEqual(["mon"]);
    expect(valueNow()).toEqual({});

    await click("wed");
    expect(valueNow()).toEqual({ days: ["mon", "wed"] });
    expect(ticked()).toEqual(["mon", "wed"]);
  });

  it("keeps the empty list with every tick gone, and the tile says so", async () => {
    const { ticked, click, valueNow } = setup();
    await click("mon");
    expect(valueNow()).toEqual({ days: [] });
    expect(ticked()).toEqual([]);
    expect(tileOf([])).toBe("keine");
  });

  it("shows a stored text as one tick and leaves it as it is until a click", async () => {
    const { ticked, click, valueNow } = setup("tue");
    expect(ticked()).toEqual(["tue"]);
    expect(valueNow()).toEqual({ days: "tue" });
    await click("mon");
    expect(valueNow()).toEqual({ days: ["tue", "mon"] });
  });

  it("keeps a row for a value the blueprint no longer offers, also taken out", async () => {
    const { wrapper, ticked, click, valueNow } = setup(["sun", "mon"]);
    expect(ticked()).toEqual(["mon", "sun"]);
    expect(wrapper.get('[data-fill-option="sun"]').text()).toContain("keine der Möglichkeiten");
    await click("tue");
    expect(valueNow()).toEqual({ days: ["sun", "mon", "tue"] });
    await click("sun");
    expect(valueNow()).toEqual({ days: ["mon", "tue"] });
    await click("sun");
    expect(valueNow()).toEqual({ days: ["mon", "tue", "sun"] });
  });

  it("says nothing about a value of one's own where the blueprint takes them", () => {
    const { wrapper } = setup(["sun"], days({ custom_value: true }));
    expect(wrapper.get('[data-fill-option="sun"]').text()).toBe("sun");
  });

  it("names them on the tile by their labels, two and a count", () => {
    expect(tileOf()).toBe("Montag");
    expect(tileOf(["tue", "mon", "wed"])).toBe("Dienstag, Montag + 1");
  });
});

describe("a list of texts (0.18, Fund 176)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("gets the YAML field, so typing replaces no list by a text", () => {
    const words = { ...days(), selector: { kind: "text", options: { multiple: true } } };
    const { wrapper } = setup(["a", "b"], { ...words, field: "yaml" });
    expect(wrapper.find("[data-fill-yaml]").exists()).toBe(true);
  });
});

describe("a number stored beside text options (Fund 187 N2)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  const numbers = days({ options: ["1", "2"] });

  it("is one ticked row, and nothing changes without a click", () => {
    const { wrapper, ticked, valueNow } = setup([1], numbers);

    expect(wrapper.findAll("[data-fill-option]")).toHaveLength(2);
    expect(ticked()).toEqual(["1"]);
    expect(valueNow()).toEqual({ days: [1] });
  });

  it("is taken out by a click on that row, not added a second time", async () => {
    const { click, valueNow } = setup([1, "2"], numbers);
    await click("1");

    expect(valueNow()).toEqual({ days: ["2"] });
  });
});
