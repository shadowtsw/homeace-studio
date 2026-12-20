// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";
import { useBlueprintFillStore } from "@/stores/blueprintFillStore";
import { useLookupsStore } from "@/stores/lookupsStore";

import RecipeView from "../RecipeView.vue";

vi.mock("@/services/editorService", async (original) => {
  const actual = await original<object>();

  return {
    ...actual,
    fetchCatalog: vi.fn<() => Promise<never>>(() => new Promise(() => {})),
    fetchDeviceWords: vi.fn<() => Promise<never>>(() => new Promise(() => {})),
  };
});

const after = {
  key: "after",
  name: "Danach",
  description: "",
  selector: { kind: "action", options: {} },
  field: "slot",
  role: "optional",
  section: null,
  default: [],
} as unknown as Ingredient;

const recipe = {
  domain: "automation",
  ingredients: [after],
  sections: [],
  flow: {
    triggers: [{ trigger: "state", entity_id: "binary_sensor.door", to: "on" }],
    actions: [
      { action: "light.turn_on", target: { entity_id: "light.hall" } },
      { "!input": "after" },
    ],
  },
} as unknown as Recipe;

const onlyIf = {
  ...after,
  key: "only_if",
  name: "Nur wenn",
  selector: { kind: "condition", options: {} },
} as unknown as Ingredient;

const FORMULA = "{{ is_state('sun.sun', 'above_horizon') }} ";
const night = { condition: "state", entity_id: "input_boolean.night", state: "off" };

const notify = { action: "notify.notify", data: { message: "Hallo" } };
const delay = { delay: { seconds: 5 } };

function setup(values: Record<string, unknown>, shown: Recipe = recipe) {
  return mount(RecipeView, {
    props: {
      recipe: shown,
      flowId: "fill:automation:homeace/door.yaml",
      isTechnicalDetailsVisible: false,
      values,
      isFilling: true,
    },
    attachTo: document.body,
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
}

describe("own steps in a place while filling in (0.17 point 6)", () => {
  beforeEach(() => setActivePinia(createPinia()));
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("shows the place's steps editable, the blueprint's own blocks around it locked", async () => {
    const wrapper = setup({ after: [notify, delay] });
    await flushPromises();

    const lane = wrapper.get("[data-slot-lane]");
    expect(lane.findAll(".flow-block").length).toBe(2);
    expect(lane.findAll(".flow-block__menu").length).toBe(2);
    expect(lane.find(".add-block-button").exists()).toBe(true);
    // The blueprint's blocks have no menu: only the steps in the place can be changed
    expect(wrapper.findAll(".flow-block__menu").length).toBe(2);
    expect(wrapper.get("[data-input='after']").text()).toContain("Danach");
  });

  it("hands a change of the steps to the page as the place's new value", async () => {
    const wrapper = setup({ after: [notify, delay] });
    await flushPromises();

    await wrapper.get("[data-slot-lane] .flow-block__menu").trigger("click");
    await flushPromises();
    const remove = [...document.body.querySelectorAll<HTMLElement>("button, [role='option']")].find(
      (item) => item.textContent?.includes("Löschen"),
    );
    remove?.click();
    await flushPromises();

    expect(wrapper.emitted("set-value")).toEqual([["after", [delay]]]);
  });

  it("leaves the value out when the last step goes", async () => {
    const wrapper = setup({ after: notify });
    await flushPromises();

    await wrapper.get("[data-slot-lane] .flow-block__menu").trigger("click");
    await flushPromises();
    [...document.body.querySelectorAll<HTMLElement>("button, [role='option']")]
      .find((item) => item.textContent?.includes("Löschen"))
      ?.click();
    await flushPromises();

    expect(wrapper.emitted("set-value")).toEqual([["after", undefined]]);
  });

  it("puts a row of the list at the end of the steps, as dropping it there does (Fund 21)", async () => {
    const wrapper = setup({ after: [notify] });
    await flushPromises();
    useLookupsStore().entities = [
      { entityId: "scene.cosy", name: "Gemütlich", shortName: "Gemütlich", domain: "scene" },
    ] as unknown as ReturnType<typeof useLookupsStore>["entities"];

    expect(useBlueprintFillStore().appendToSlot("after", "scene.cosy")).toBe(true);
    await flushPromises();

    const [[key, steps]] = wrapper.emitted("set-value") as [[string, Record<string, unknown>[]]];
    expect(key).toBe("after");
    expect(steps).toHaveLength(2);
    expect(steps[0]).toEqual(notify);
    expect(steps[1]).toMatchObject({
      action: "scene.turn_on",
      target: { entity_id: "scene.cosy" },
    });
  });

  it("shows a formula as text among own conditions and saves it unchanged (Session 110)", async () => {
    const withConditions = {
      ...recipe,
      ingredients: [onlyIf, after],
      flow: { ...recipe.flow, conditions: [{ "!input": "only_if" }] },
    } as unknown as Recipe;
    const wrapper = setup({ only_if: [night, FORMULA] }, withConditions);
    await flushPromises();

    const lane = wrapper.get("[data-input='only_if'] [data-slot-lane]");
    expect(lane.findAll(".flow-block")).toHaveLength(2);
    expect(lane.text()).toContain("is_state('sun.sun', 'above_horizon')");
    expect(wrapper.get("[data-input='only_if']").text()).toContain("Nur wenn");

    // Its menu says why two lines are grey, as in a flow (Session 107)
    const [first, formula] = lane.findAll(".flow-block__menu");
    await formula!.trigger("click");
    await flushPromises();
    const lines = () => [
      ...document.body.querySelectorAll<HTMLButtonElement>("button, [role='option']"),
    ];
    const line = (text: string) => lines().find((item) => item.textContent?.includes(text));
    expect(line("Deaktivieren")?.disabled).toBe(true);
    expect(line("Beschreibung")?.disabled).toBe(true);
    expect(line("Deaktivieren")?.textContent).toContain(de.flow.kept.shortForm);
    await formula!.trigger("click");
    await flushPromises();

    // Deleting the other condition leaves the text as it was, blanks included
    await first!.trigger("click");
    await flushPromises();
    line("Löschen")?.click();
    await flushPromises();
    expect(wrapper.emitted("set-value")).toEqual([["only_if", [FORMULA]]]);
  });

  it("names what a place for conditions runs when it is left empty, a formula too", async () => {
    const filled = { ...onlyIf, default: [FORMULA, night] } as unknown as Ingredient;
    const wrapper = setup({}, {
      ...recipe,
      ingredients: [filled],
      flow: { ...recipe.flow, conditions: [{ "!input": "only_if" }], actions: [] },
    } as unknown as Recipe);
    await flushPromises();

    const text = wrapper.text();
    expect(text).toContain("Leer gelassen: „Template“, „");
    expect(text).not.toContain("Unbekannt");
  });

  it("forgets the place when it goes", async () => {
    const wrapper = setup({ after: [notify] });
    await flushPromises();
    wrapper.unmount();
    expect(useBlueprintFillStore().appendToSlot("after", "scene.cosy")).toBe(false);
  });

  it("shows no lane while only looking at a blueprint", async () => {
    const wrapper = mount(RecipeView, {
      props: { recipe, flowId: "homeace/door.yaml", isTechnicalDetailsVisible: false },
      attachTo: document.body,
      global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
    });
    await flushPromises();

    expect(wrapper.find("[data-slot-lane]").exists()).toBe(false);
    expect(wrapper.find(".flow-block--slot").exists()).toBe(true);
  });
});
