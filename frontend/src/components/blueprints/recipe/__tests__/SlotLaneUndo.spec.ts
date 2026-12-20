// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import type { Recipe } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";
import { useFlowFoldsStore } from "@/stores/flowFoldsStore";
import { useToastStore } from "@/stores/toastStore";

import RecipeView from "../RecipeView.vue";

vi.mock("@/services/editorService", async (original) => {
  const actual = await original<object>();

  return {
    ...actual,
    fetchCatalog: vi.fn<() => Promise<never>>(() => new Promise(() => {})),
    fetchDeviceWords: vi.fn<() => Promise<never>>(() => new Promise(() => {})),
  };
});

window.CSS ??= {} as typeof CSS;
window.CSS.escape ??= (value: string) => value;
Element.prototype.scrollIntoView ??= () => undefined;

const FLOW_ID = "automation.door";
const recipe = {
  domain: "automation",
  ingredients: [
    {
      key: "after",
      name: "Danach",
      description: "",
      selector: { kind: "action", options: {} },
      field: "slot",
      role: "optional",
      section: null,
      default: [],
    },
  ],
  sections: [],
  flow: { triggers: [], actions: [{ "!input": "after" }] },
} as unknown as Recipe;
const [stepA, stepB] = [{ event: "step_a" }, { event: "step_b" }];
const ifThen = { if: [], then: [{ event: "step_dark" }] }; // oxlint-disable-line unicorn/no-thenable

/** The page that holds the values, as a filled in blueprint's. */
async function setup(after: unknown) {
  const wrapper = mount(RecipeView, {
    props: {
      recipe,
      flowId: FLOW_ID,
      isTechnicalDetailsVisible: false,
      isFilling: true,
      values: { after },
      "onSet-value": (key: string, value: unknown) => {
        void wrapper.setProps({ values: value === undefined ? {} : { [key]: value } });
      },
    },
    attachTo: document.body,
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
  await flushPromises();
  const toasts = useToastStore();
  return {
    wrapper,
    toasts,
    steps: () => wrapper.props("values")?.after,
    async remove(index: number) {
      const block = wrapper.get(`[data-block-id="slot:after:actions.${index}"]`);
      await block.get('[data-block-button="remove"]').trigger("click");
      await flushPromises();
    },
    async undo(index = -1) {
      const toast = toasts.toasts.filter((item) => item.undo).at(index);
      toasts.dismiss(toast?.id ?? -1);
      toast?.undo?.();
      await flushPromises();
    },
  };
}

describe("„Rückgängig“ in a place for own steps (0.17.1)", () => {
  beforeEach(() => {
    localStorage.clear();
    setActivePinia(createPinia());
  });
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("brings a step back to its place, folded as it was", async () => {
    const t = await setup([stepA, ifThen, stepB]);
    const folds = useFlowFoldsStore();
    const flowId = `${FLOW_ID}#after`;
    folds.setFolded({ flowId, places: ["actions.1"] });
    const title = t.wrapper.get('[data-block-id="slot:after:actions.1"] .flow-block__title').text();
    await t.remove(1);
    expect(t.steps()).toEqual([stepA, stepB]);
    expect(folds.foldedOf(flowId).size).toBe(0);
    // Named as the step stands in the place (0.17.2)
    expect(t.toasts.toasts[0]?.text).toBe(`„${title}“ gelöscht`);

    await t.undo();

    expect(t.steps()).toEqual([stepA, ifThen, stepB]);
    expect([...folds.foldedOf(flowId)]).toEqual(["actions.1"]);
  });

  it("keeps what was deleted after it", async () => {
    const t = await setup([stepA, ifThen, stepB]);
    await t.remove(0);
    await t.remove(0);
    await t.undo(0);

    expect(t.steps()).toEqual([stepA, stepB]);
  });

  it("ends with the page: its values are no longer this one's", async () => {
    const t = await setup([stepA, stepB]);
    await t.remove(0);
    expect(t.toasts.toasts).toHaveLength(1);

    t.wrapper.unmount();

    expect(t.toasts.toasts).toHaveLength(0);
  });
});
