// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import { createI18n } from "vue-i18n";

import { RECIPE_MARKS, type RecipeMarks } from "@/composables/blueprints/recipeMarks";
import { FLOW_EDITING, type FlowEditing } from "@/composables/flow/flowEditing";
import { inputRef } from "@/core/blueprints/import/tree";
import type { Recipe } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";
import { recipeDisplayFlow } from "@/utils/blueprints/recipeFlow";
import type { FlowTexts } from "@/utils/flow/toDisplayFlow";

import FlowBlock from "../FlowBlock.vue";

const texts = {
  titles: {},
  labels: {},
  choices: {},
  variants: {},
  behaviors: {},
  offset: { none: "", before: (v: string) => v, after: (v: string) => v },
} as unknown as FlowTexts;

const recipe = (condition: Record<string, unknown>): Recipe => ({
  formatVersion: 1,
  domain: "automation",
  name: "Alarm",
  description: "",
  author: "",
  sourceUrl: "",
  minVersion: "",
  sections: [],
  ingredients: [
    {
      key: "lux",
      name: "Helligkeit",
      description: "",
      selector: { kind: "entity", options: {} },
      field: "thing",
      role: "required",
      section: null,
      bridges: [{ variable: "lux" }],
    },
  ],
  flow: {
    triggers: [{ trigger: "state", entity_id: inputRef("lux") }],
    conditions: [condition],
    actions: [],
  },
});

/** The condition of an own blueprint being edited, in the page's flow. */
function setup(condition: Record<string, unknown>, { isEditable = true } = {}) {
  const shown = recipeDisplayFlow({
    recipe: recipe(condition),
    entityNames: {},
    catalog: null,
    texts,
  }).conditions[0];
  if (!shown) throw new Error("no condition");
  const openEditor = vi.fn<FlowEditing["openEditor"]>();
  const editing = {
    isEditable: ref(isEditable),
    openEditor,
    blockButtons: { optionsOf: () => [], pick: () => undefined },
    dropHoverKey: ref(null),
    dropOpenKeys: ref(new Set<string>()),
    describingId: ref(null),
  } as unknown as FlowEditing;
  const marks: RecipeMarks = {
    marked: ref(null),
    currentBlock: ref(null),
    pick: () => undefined,
    nameOf: (key) => key,
    isAuthoring: isEditable,
  };
  const wrapper = mount(FlowBlock, {
    props: { block: shown, isTechnicalDetailsVisible: false },
    global: {
      plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
      provide: { [FLOW_EDITING as symbol]: editing, [RECIPE_MARKS as symbol]: marks },
    },
  });
  return { wrapper, openEditor };
}

describe("formulas of an own blueprint (0.17-Fund 72)", () => {
  it("opens the formula window for an empty template", async () => {
    const { wrapper, openEditor } = setup({ condition: "template" });

    await wrapper.get(".flow-block-chip--missing").trigger("click");

    expect(openEditor).toHaveBeenCalledOnce();
    expect(openEditor.mock.calls[0]?.[0].edit).toMatchObject({
      path: ["conditions", 0, "value_template"],
      editor: { type: "template" },
    });
  });

  it("opens it for a formula without an ingredient", async () => {
    const { wrapper, openEditor } = setup({
      condition: "template",
      value_template: "{{ is_state('sun.sun', 'above_horizon') }}",
    });

    await wrapper.get(".flow-block-chip").trigger("click");

    expect(openEditor.mock.calls[0]?.[0].edit.value).toBe(
      "{{ is_state('sun.sun', 'above_horizon') }}",
    );
  });

  it("opens it for a formula that reads an ingredient, and names the ingredient behind it", async () => {
    const { wrapper, openEditor } = setup({
      condition: "template",
      value_template: "{{ states(lux) | int < 30 }}",
    });

    await wrapper.get("[data-formula-change]").trigger("click");

    const edit = openEditor.mock.calls[0]?.[0].edit;
    expect(edit?.value).toBe("{{ states(lux) | int < 30 }}");
    expect([...(edit?.variables?.names ?? [])]).toEqual([["lux", "Helligkeit"]]);
    expect(edit?.variables?.isEarly).toBe(false);
  });

  it("offers no change where the blueprint is only looked at", () => {
    const { wrapper } = setup(
      { condition: "template", value_template: "{{ states(lux) | int < 30 }}" },
      { isEditable: false },
    );

    expect(wrapper.find("[data-formula-change]").exists()).toBe(false);
  });
});
