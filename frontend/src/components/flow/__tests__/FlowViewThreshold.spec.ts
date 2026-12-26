// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { computed, defineComponent, h, provide, ref } from "vue";
import { createI18n } from "vue-i18n";

import { RECIPE_MARKS, type RecipeMarks } from "@/composables/blueprints/recipeMarks";
import { FLOW_HA_PAGE } from "@/composables/flow/flowEditing";
import type { BlockExtras } from "@/composables/flow/useFlowPopover";
import { useFlowTexts } from "@/composables/texts/useFlowTexts";
import de from "@/locales/de";
import { haWindow } from "@/services/iconPacksService";
import type { EditorCatalog, FlowChange } from "@/types/editor";
import { applyFlowChange } from "@/utils/flow/flowChanges";
import { toDisplayFlow } from "@/utils/flow/toDisplayFlow";

import FlowView from "../FlowView.vue";

vi.mock("@/services/iconPacksService", () => ({ haWindow: vi.fn<() => Window | null>() }));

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

type Config = Record<string, unknown>;

const REASON = "Die Schwelle stellst du in Home Assistant ein.";
const REASON_OWN = "Die Schwelle lässt sich hier noch nicht ändern.";
const HA_PAGE = "/config/automation/edit/17";
const catalog = {
  triggers: {
    "motion.detected": { name: "Bewegung erkannt", description: null, target: null, fields: {} },
    "temperature.crossed_threshold": {
      name: "Temperatur überschreitet Schwelle",
      description: null,
      target: null,
      fields: {
        threshold: {
          name: "Schwelle",
          description: null,
          required: true,
          selector: { numeric_threshold: { mode: "crossed" } },
        },
      },
    },
  },
  conditions: {},
  actions: {},
} as unknown as EditorCatalog;

const crossed = (options?: Config): Config => ({
  trigger: "temperature.crossed_threshold",
  ...(options ? { options } : {}),
});
const ABOVE_20 = {
  threshold: { type: "above", value: { number: 20, unit_of_measurement: "°C" } },
};

/** What the page of an own blueprint hands to its flow (RecipeView, useOwnSlots). */
const OWN_MARKS: RecipeMarks = {
  marked: ref(null),
  currentBlock: ref(null),
  pick: () => undefined,
  nameOf: (key) => key,
  isAuthoring: true,
};
const OWN_EXTRAS: BlockExtras = {
  options: () => [],
  pick: () => undefined,
  addOptions: () => [],
  addPick: () => undefined,
};

/** The flow view on a config that takes every change, as the editor store does with its draft. */
function setup(
  start: Config,
  {
    isEditable = true,
    isTechnical = false,
    haPage = HA_PAGE as string | null,
    isOwnBlueprint = false,
  } = {},
) {
  const config = ref<Config>(start);
  const sent: FlowChange[] = [];
  const Page = defineComponent(() => {
    provide(
      FLOW_HA_PAGE,
      computed(() => haPage),
    );
    if (isOwnBlueprint) provide(RECIPE_MARKS, OWN_MARKS);
    const texts = useFlowTexts();
    const flow = computed(() =>
      toDisplayFlow({
        flow: {
          entityId: "automation.x",
          kind: "automation",
          config: config.value,
          entityNames: {},
          isEditable,
        },
        catalog,
        texts: texts.value,
      }),
    );
    return () =>
      h(FlowView, {
        entityId: "automation.x",
        flow: flow.value,
        kind: "automation",
        isLoading: false,
        hasError: false,
        isEditable,
        isTechnicalDetailsVisible: isTechnical,
        catalog,
        areaId: null,
        blockExtras: isOwnBlueprint ? OWN_EXTRAS : undefined,
        onChange: (change: FlowChange) => {
          sent.push(change);
          config.value = applyFlowChange({ config: config.value, change });
        },
      });
  });
  const wrapper = mount(Page, {
    global: {
      plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
      stubs: { teleport: true },
    },
    attachTo: document.body,
  });
  return { wrapper, config, sent };
}

beforeEach(() => {
  setActivePinia(createPinia());
  // The link to HA's editor only shows inside HA
  vi.mocked(haWindow).mockReturnValue({ navigator: {} } as ReturnType<typeof haWindow>);
});
afterEach(() => {
  vi.mocked(haWindow).mockReset();
  document.body.innerHTML = "";
});

describe("HA's threshold in the flow view (0.17.0, G7)", () => {
  it.each([false, true])(
    "lists a type that needs one in grey with the reason (technical view: %s)",
    async (isTechnical) => {
      const { wrapper, sent } = setup({ triggers: [], actions: [] }, { isTechnical });
      await wrapper.get("[data-drop-section='trigger'] .add-block-button").trigger("click");
      const lineOf = (label: string) =>
        wrapper
          .findAll(".choice-list__item")
          .find((item) => item.find(".choice-list__main > span").text() === label);
      const locked = lineOf("Temperatur überschreitet Schwelle");

      expect(locked?.attributes("disabled")).toBeDefined();
      expect(locked?.find("small").text()).toBe(REASON);
      await locked?.trigger("click");
      expect(sent).toEqual([]);

      // The others are added as before
      await lineOf("Bewegung erkannt")?.trigger("click");
      expect(sent).toEqual([
        { type: "insert", listPath: ["triggers"], item: { trigger: "motion.detected" } },
      ]);
    },
  );

  it("shows one that is there in words, with the reason and the way to Home Assistant", () => {
    const { wrapper } = setup({ triggers: [crossed(ABOVE_20)], actions: [] });
    const block = wrapper.get("[data-block-id='triggers.0']");

    expect(block.text()).toContain("Schwelle");
    expect(block.text()).toContain("über 20 °C");
    expect(block.findAll("button.flow-block-chip--editable")).toHaveLength(0);
    expect(block.get("[data-lock='threshold'] p").text()).toBe(REASON);
    expect(block.get("[data-lock='threshold'] a").attributes("href")).toBe(HA_PAGE);
    expect(block.get("[data-lock='threshold'] a").text()).toBe("In HA bearbeiten");
  });

  it("says the same where it is missing", () => {
    const { wrapper } = setup({ triggers: [crossed()], actions: [] });

    expect(wrapper.find(".flow-block-chip--missing").text()).toBe("Schwelle");
    expect(wrapper.find("[data-lock='threshold']").exists()).toBe(true);
  });

  it("gives the reason without a link where Home Assistant has no editor for the flow", () => {
    const { wrapper } = setup({ triggers: [crossed(ABOVE_20)], actions: [] }, { haPage: null });

    expect(wrapper.get("[data-lock='threshold']").text()).toBe(REASON);
    expect(wrapper.find("[data-lock='threshold'] a").exists()).toBe(false);
  });

  it("does not send to Home Assistant from an own blueprint, which has no editor there", async () => {
    const { wrapper } = setup(
      { triggers: [crossed(ABOVE_20)], actions: [] },
      { haPage: null, isOwnBlueprint: true },
    );
    expect(wrapper.get("[data-lock='threshold']").text()).toBe(REASON_OWN);

    await wrapper.get("[data-drop-section='trigger'] .add-block-button").trigger("click");
    const locked = wrapper
      .findAll(".choice-list__item")
      .filter((item) => item.find("small").exists());
    expect(locked.map((item) => item.find("small").text())).toEqual([REASON_OWN]);
    expect(wrapper.text()).not.toContain(REASON);
  });

  it("says nothing in a flow that is only read", () => {
    const { wrapper } = setup(
      { triggers: [crossed(ABOVE_20)], actions: [] },
      { isEditable: false },
    );

    expect(wrapper.text()).toContain("über 20 °C");
    expect(wrapper.find("[data-lock='threshold']").exists()).toBe(false);
  });
});
