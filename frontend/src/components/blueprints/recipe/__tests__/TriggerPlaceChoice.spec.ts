// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { defineComponent, h } from "vue";
import { createI18n } from "vue-i18n";

import FlowView from "@/components/flow/FlowView.vue";
import { useFlowTexts } from "@/composables/texts/useFlowTexts";
import type { Recipe } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";
import type { EditorCatalog, FlowChange } from "@/types/editor";
import { recipeDisplayFlow } from "@/utils/blueprints/recipeFlow";

// jsdom lays nothing out, so it watches neither sizes nor media, and scrolls nowhere
window.ResizeObserver = class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};
window.matchMedia = (query: string) =>
  ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }) as unknown as MediaQueryList;
Element.prototype.scrollIntoView ??= () => undefined;

const catalog = { triggers: {}, conditions: {}, actions: {} } as unknown as EditorCatalog;

/** An own blueprint with a place for own triggers beside one of its own. */
const recipe = {
  domain: "automation",
  sections: [],
  ingredients: [
    {
      key: "more",
      name: "Weitere Auslöser",
      description: "",
      selector: { kind: "trigger", options: {} },
      field: "slot",
      role: "optional",
      section: null,
      default: [],
    },
  ],
  flow: {
    triggers: [
      { "!input": "more" },
      { trigger: "state", entity_id: "binary_sensor.door", to: "on", id: "an" },
    ],
    conditions: [{ condition: "trigger", id: "an" }],
    actions: [],
  },
} as unknown as Recipe;

describe('"Ausgelöst durch" beside a place for own triggers (Session 110, finding 3)', () => {
  beforeEach(() => setActivePinia(createPinia()));
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("shows the place grey with the reason; a click on it picks nothing", async () => {
    const sent: FlowChange[] = [];
    const Page = defineComponent(() => {
      const texts = useFlowTexts();
      return () =>
        h(FlowView, {
          entityId: "blueprint:automation:homeace/door.yaml",
          flow: recipeDisplayFlow({ recipe, entityNames: {}, catalog, texts: texts.value }),
          kind: "automation",
          isLoading: false,
          hasError: false,
          isEditable: true,
          isTechnicalDetailsVisible: false,
          catalog,
          areaId: null,
          onChange: (change: FlowChange) => sent.push(change),
        });
    });
    const wrapper = mount(Page, {
      global: {
        plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
        stubs: { teleport: true },
      },
      attachTo: document.body,
    });
    await wrapper.get('[data-path="conditions.0.id"]').trigger("click");
    await flushPromises();

    const [place, own] = wrapper.findAll(".chip-editor .choice-list__item");
    expect(place!.text()).toContain("Weitere Auslöser");
    expect(place!.text()).toContain(
      "Die Auslöser in diesem Platz wählt jeder selbst, darum kann er hier keine ID bekommen.",
    );
    expect((place!.element as HTMLButtonElement).disabled).toBe(true);
    expect((own!.element as HTMLButtonElement).disabled).toBe(false);

    await place!.trigger("click");
    expect(place!.attributes("aria-selected")).toBe("false");
    const apply = wrapper
      .findAll(".chip-editor button")
      .find((item) => item.text() === de.flow.edit.apply);
    await apply!.trigger("click");
    expect(sent).toEqual([]);
  });
});
