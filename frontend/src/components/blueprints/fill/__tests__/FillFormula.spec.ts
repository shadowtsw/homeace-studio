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
    ingredient("wait", "duration"),
    ingredient("pause", "duration", { bridges: [{ variable: "pause" }] }),
  ],
  sections: [],
  flow: {
    triggers: [{ trigger: "numeric_state", entity_id: "sensor.lux", below: ref("limit") }],
    actions: [
      { action: "climate.set_temperature", data: { temperature: ref("target") } },
      { action: "notify.x", data: { message: ref("message") } },
      { delay: ref("wait") },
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
      `${de.blueprints.fill.list.helperHint} ${de.blueprints.fill.list.helperOut}`,
    );

    const { page: text } = setup("message", "Hallo");
    expect(text.get("[data-fill-helper-hint]").text()).toBe(de.blueprints.fill.list.helperHint);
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
