// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h } from "vue";
import { createI18n } from "vue-i18n";

import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";
import { renderTemplate } from "@/services/templatesService";
import { useBlueprintFillStore } from "@/stores/blueprintFillStore";
import { useFillFormulaStore } from "@/stores/fillFormulaStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { EntityOption } from "@/types/editor";
import { conditionalOf } from "@/utils/blueprints/conditionalValues";

import BlueprintFillList from "../BlueprintFillList.vue";
import FillFormulaWindow from "../FillFormulaWindow.vue";
import FillValue from "../FillValue.vue";

vi.mock("@/services/templatesService", () => ({ renderTemplate: vi.fn<typeof renderTemplate>() }));

const PlainEditor = defineComponent({
  props: { modelValue: { type: String, required: true } },
  emits: ["update:modelValue"],
  setup(props, { emit, expose }) {
    expose({ insertAtCursor: () => undefined, focus: () => undefined });
    return () =>
      h("textarea", {
        value: props.modelValue,
        onInput: (event: Event) =>
          emit("update:modelValue", (event.target as HTMLTextAreaElement).value),
      });
  },
});

const ref = (key: string) => ({ "!input": key });
const ingredient = (key: string, field: string, extra: Partial<Ingredient> = {}) =>
  ({
    key,
    name: key,
    description: "",
    selector: { kind: field, options: {} },
    field,
    role: "optional",
    section: null,
    ...extra,
  }) as Ingredient;

const recipe = {
  domain: "automation",
  ingredients: [
    ingredient("target", "number", { default: 21 }),
    ingredient("limit", "number"),
    ingredient("message", "text"),
    ingredient("warm", "number", { default: "{{ states('sensor.outside') | float + 1 }}" }),
    ingredient("start", "time", { default: "6:30:00" }),
    ingredient("event", "text"),
    ingredient("wait", "duration"),
    ingredient("pause", "duration", { name: "Pause", bridges: [{ variable: "pause" }] }),
  ],
  sections: [],
  flow: {
    triggers: [{ trigger: "numeric_state", entity_id: "sensor.lux", below: ref("limit") }],
    actions: [
      { action: "climate.set_temperature", data: { temperature: ref("target") } },
      { action: "notify.x", data: { message: ref("message") } },
      { delay: ref("wait") },
      { action: "climate.set_temperature", data: { temperature: ref("warm") } },
      { action: "input_datetime.set_datetime", data: { time: ref("start") } },
      { event: ref("event") },
    ],
  },
} as unknown as Recipe;

const FORMULA = "{{ states('sensor.outside')|float  + 2 }}";
const i18n = () => createI18n({ legacy: false, locale: "de", messages: { de } });
const mounted: { unmount: () => void }[] = [];

/** The list column, one tile and the window over both, on one filling. */
function setup(marked: string, value?: unknown) {
  const store = useBlueprintFillStore();
  store.fill = {
    target: { domain: "automation", path: "homeace/heat.yaml" },
    recipe,
    blueprintName: "Heizung",
    name: "Heizung",
    icon: "",
    categoryPath: "",
    areaId: null,
    labelIds: [],
    isOn: true,
    values: value === undefined ? {} : { [marked]: value },
    suggested: [],
    marked,
  } as never;
  useLookupsStore().entities = [];
  const own = recipe.ingredients.find((item) => item.key === marked) as Ingredient;
  const Page = defineComponent({
    setup: () => () => [
      h(BlueprintFillList),
      h(FillValue, {
        ingredient: own,
        value: store.fill?.values[marked],
        names: {},
        onUpdate: (next: unknown) => store.setValue(marked, next),
      }),
      h(FillFormulaWindow, { isTechnicalDetailsVisible: false }),
    ],
  });
  const page = mount(Page, {
    attachTo: document.body,
    global: { plugins: [i18n()], stubs: { CodeEditor: PlainEditor } },
  });
  mounted.push(page);
  return { page, stored: () => store.fill?.values[marked] };
}

const popover = () => document.querySelector<HTMLElement>("[role=dialog]");
const field = () => popover()?.querySelector("textarea") as HTMLTextAreaElement;
async function type(text: string): Promise<void> {
  field().value = text;
  field().dispatchEvent(new Event("input"));
  await flushPromises();
}
async function applyIt(): Promise<void> {
  popover()?.querySelector<HTMLElement>(".btn--primary")?.click();
  await flushPromises();
}

describe("a formula while filling in a blueprint (0.18, Fund 161)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.mocked(renderTemplate).mockResolvedValue({ result: 1, entities: [], watchesAll: false });
  });
  afterEach(() => {
    mounted.splice(0).forEach((page) => page.unmount());
    vi.mocked(renderTemplate).mockReset();
  });

  it("offers the row under „Je nachdem …“, and writes what was typed", async () => {
    const { page, stored } = setup("target", 21);
    const rows = page.findAll(".fill-list__row").map((row) => row.attributes());
    expect("data-fill-conditional-row" in (rows[0] ?? {})).toBe(true);
    expect("data-fill-formula-row" in (rows[1] ?? {})).toBe(true);
    expect(page.get("[data-fill-formula-row]").text()).toContain("Außentemperatur plus 2");

    await page.get("[data-fill-formula-row]").trigger("click");
    await flushPromises();
    expect(field().value).toBe("");
    await type(FORMULA);
    await applyIt();

    expect(stored()).toBe(FORMULA);
    expect(popover()).toBeNull();
    expect(page.get("[data-fill-formula]").text()).toBe(FORMULA);
    expect(page.get("[data-fill-formula]").attributes("title")).toBe(FORMULA);
    expect(page.find("input[type=number]").exists()).toBe(false);
    expect(page.get("[data-fill-formula-row]").classes()).toContain("fill-list__row--on");
  });

  it("says above the helpers that the run ends without one, for a number an action sends", () => {
    const { page } = setup("target", 21);
    expect(page.get("[data-fill-helper-hint]").text()).toBe(
      `${de.blueprints.fill.list.helperSensorHint} ${de.blueprints.fill.list.helperOut}`,
    );
  });

  it("says that a text sends the word „unavailable“ while its helper is out", () => {
    const { page } = setup("message", "Hallo");
    expect(page.get("[data-fill-helper-hint]").text()).toBe(
      `${de.blueprints.fill.list.helperSensorHint} ${de.blueprints.fill.list.helperWord}`,
    );
  });

  it("opens the stored formula from the tile and leaves it alone when nothing is changed", async () => {
    const { page, stored } = setup("target", FORMULA);
    await page.get("[data-fill-formula]").trigger("click");
    await flushPromises();
    expect(field().value).toBe(FORMULA);

    await applyIt();
    expect(stored()).toBe(FORMULA);
    expect(popover()).toBeNull();
  });

  it("closes with a second click on the button, and keeps the value when the formula is emptied", async () => {
    const { page, stored } = setup("target", FORMULA);
    await page.get("[data-fill-formula]").trigger("click");
    await page.get("[data-fill-formula]").trigger("click");
    expect(popover()).toBeNull();

    await page.get("[data-fill-formula]").trigger("click");
    await flushPromises();
    await type("");
    await applyIt();
    expect(stored()).toBe(FORMULA);
  });

  it("goes back to a fixed value with „×“", async () => {
    const { page, stored } = setup("target", FORMULA);
    await page.get("[data-fill-fixed-again]").trigger("click");
    expect(stored()).toBeUndefined();
    expect((page.get("input[type=number]").element as HTMLInputElement).value).toBe("21");
  });

  it("keeps the cursor in a text while a formula is typed there, and shows the button after", async () => {
    const { page } = setup("message", "Hallo");
    const input = page.get<HTMLInputElement>("[data-fill-input=message]");
    await input.trigger("focus");
    await input.setValue("Es sind {{ 1 }} Grad");
    expect(page.find("[data-fill-formula]").exists()).toBe(false);

    await input.trigger("blur");
    expect(page.get("[data-fill-formula]").text()).toBe("Es sind {{ 1 }} Grad");
  });

  it("has no row where HA takes no formula, but shows one that is stored", async () => {
    const { page } = setup("limit", "{{ 5 }}");
    expect(page.find("[data-fill-formula-row]").exists()).toBe(false);
    expect(page.find("[data-fill-formula]").exists()).toBe(false);
    expect(page.get("[data-fill-formula-text]").text()).toBe("{{ 5 }}");
  });

  it("shows a formula the blueprint has as its default, quiet and without „×“ (review 328, 4)", async () => {
    const { page, stored } = setup("warm");
    const button = page.get("[data-fill-formula]");
    expect(button.text()).toBe("{{ states('sensor.outside') | float + 1 }}");
    expect(button.classes()).toContain("fill-value-button--default");
    expect(page.find("[data-fill-fixed-again]").exists()).toBe(false);
    expect(page.get("[data-fill-formula-row]").classes()).toContain("fill-list__row--on");

    await button.trigger("click");
    await flushPromises();
    await applyIt();
    expect(stored()).toBeUndefined();
  });

  it("shows „7:00“ in the time field and keeps it as it is written (review 328, 5)", () => {
    const { page, stored } = setup("start", "7:00");
    const input = () => page.get<HTMLInputElement>("[data-fill-input=start]").element.value;
    expect(input()).toBe("07:00");
    expect(page.find("[data-fill-formula]").exists()).toBe(false);
    expect(stored()).toBe("7:00");

    const { page: other } = setup("start");
    const shown = other.get<HTMLInputElement>("[data-fill-input=start]").element.value;
    expect(shown).toMatch(/^06:30/);
  });

  it("opens with the formula behind a helper or „Je nachdem“ (review 328, 6)", async () => {
    const helper = "{{ states('input_number.t') | float }}";
    const cases = "{{ 17 if (states('zone.home') | float(0) < 1) else 21 }}";
    expect(conditionalOf(cases)).not.toBeNull();
    for (const value of [helper, cases]) {
      const { page, stored } = setup("target", value);
      expect(page.find("[data-fill-formula]").exists()).toBe(false);
      await page.get("[data-fill-formula-row]").trigger("click");
      await flushPromises();
      expect(field().value).toBe(value);
      await applyIt();
      expect(stored()).toBe(value);
    }
  });

  it("shows no error for a variable of the blueprint (review 328, 7)", async () => {
    vi.useFakeTimers();
    const { page } = setup("message", "Aus in {{ pause }} Minuten");
    await page.get("[data-fill-formula]").trigger("click");
    await vi.advanceTimersByTimeAsync(2000);
    vi.useRealTimers();
    expect(renderTemplate).not.toHaveBeenCalled();
    expect(popover()?.querySelector("[data-formula-result]")?.textContent).toContain(
      "es hängt von „Pause“ ab",
    );
    expect(popover()?.querySelector("[data-formula-fixed-thing]")).toBeNull();
  });

  it("calls „×“ at a text with a formula what it does (review 328, 9)", () => {
    const { page } = setup("message", "Es sind {{ 1 }} Grad");
    const label = page.get("[data-fill-fixed-again]").attributes("aria-label");
    expect(label).toBe(de.blueprints.fill.removeFormula);

    const { page: number } = setup("target", FORMULA);
    expect(number.get("[data-fill-fixed-again]").attributes("aria-label")).toBe(
      de.blueprints.fill.fixedAgain,
    );
  });

  it("says where HA takes no formula, and keeps what is stored there (review 328, 1 and 2)", () => {
    const sentence = de.blueprints.formula.refused;
    const { page, stored } = setup("limit", 5);
    expect(page.get("[data-fill-no-formula]").text()).toBe(sentence);
    expect(stored()).toBe(5);

    // An event's name keeps a formula, a helper and "Je nachdem" from before, and shows them
    const { page: event, stored: name } = setup("event", "{{ states('input_text.name') }}");
    expect(event.get("[data-fill-no-formula]").text()).toBe(sentence);
    expect(event.find("[data-fill-conditional-row]").exists()).toBe(false);
    expect(event.get("[data-fill-helper]").text()).toBe("input_text.name");
    expect(name()).toBe("{{ states('input_text.name') }}");

    const { page: typed } = setup("event", "x_{{ 1 }}");
    expect(typed.get<HTMLInputElement>("[data-fill-input=event]").element.value).toBe("x_{{ 1 }}");

    const { page: offered } = setup("target", 21);
    expect(offered.find("[data-fill-no-formula]").exists()).toBe(false);
  });

  it("offers a duration the row too, or says that only a fixed value works", () => {
    const { page } = setup("wait", "00:05:00");
    expect(page.get("[data-fill-formula-row]").text()).toContain("mal 60");
    expect(page.find("[data-fill-conditional-row]").exists()).toBe(false);

    const { page: other } = setup("pause", "00:05:00");
    expect(other.find("[data-fill-formula-row]").exists()).toBe(false);
    expect(other.get("[data-fill-fixed-only]").text()).toBe(de.blueprints.fill.list.fixedOnly);
  });

  it("never shows what a password helper holds: list, tile, window and note", async () => {
    const PIN = "input_text.pin";
    const secret = {
      entityId: PIN,
      name: "PIN",
      shortName: "PIN",
      domain: "input_text",
      unit: null,
    };
    const formula = `Code: {{ states('${PIN}') }}`;
    const { page } = setup("message", formula);
    useLookupsStore().entities = [
      { ...secret, state: "4711", isStateHidden: true } as unknown as EntityOption,
    ];
    await flushPromises();
    expect(page.get(`[data-fill-candidate="${PIN}"]`).text()).toContain("verdeckt");

    await page.get("[data-fill-formula]").trigger("click");
    await flushPromises();
    expect(field().value).toBe(formula);
    expect(document.body.innerHTML).not.toContain("4711");
  });

  it("closes the window when the filling is dropped", async () => {
    const { page } = setup("target", FORMULA);
    await page.get("[data-fill-formula]").trigger("click");
    useBlueprintFillStore().fill = null;
    await flushPromises();
    expect(popover()).toBeNull();
    expect(useFillFormulaStore().openKey).toBeNull();
  });
});
