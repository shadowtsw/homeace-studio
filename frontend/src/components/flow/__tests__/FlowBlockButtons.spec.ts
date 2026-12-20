// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import type { DisplayBlock, DisplayFlow, EditorCatalog, Flow } from "@/types/editor";
import { toDisplayFlow, type FlowTexts } from "@/utils/flow/toDisplayFlow";

import FlowView from "../FlowView.vue";

window.CSS ??= {} as typeof CSS;
window.CSS.escape ??= (value: string) => value;

const catalog = { triggers: {}, conditions: {}, actions: {} } as unknown as EditorCatalog;
const texts = {
  titles: {},
  labels: {},
  choices: {},
  entity: "Entität",
} as unknown as FlowTexts;

interface Options {
  isEditable?: boolean;
  removeNote?: (part: { id: string }) => string | null;
  adapt?: (flow: DisplayFlow) => DisplayFlow;
}

function setup({ isEditable = true, removeNote, adapt = (flow) => flow }: Options = {}) {
  const flow: Flow = {
    entityId: "automation.test",
    kind: "automation",
    config: { triggers: [], conditions: [], actions: [{ delay: 1 }, { delay: 2 }] },
    entityNames: {},
    isEditable,
  };
  const wrapper = mount(FlowView, {
    props: {
      entityId: flow.entityId,
      flow: adapt(toDisplayFlow({ flow, catalog, texts })),
      kind: "automation",
      isLoading: false,
      hasError: false,
      isEditable,
      isTechnicalDetailsVisible: false,
      catalog,
      areaId: null,
      removeNote,
    },
    global: {
      plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
      stubs: { teleport: true },
    },
    attachTo: document.body,
  });
  return {
    wrapper,
    group: () => wrapper.find('[data-block-id="actions.1"] .flow-block-buttons'),
    buttons: () => wrapper.findAll('[data-block-id="actions.1"] .flow-block-buttons button'),
    changes: () => wrapper.emitted("change")?.map(([change]) => change),
  };
}

const withBlock = (extra: Partial<DisplayBlock>) => (flow: DisplayFlow) => ({
  ...flow,
  actions: flow.actions.map((block) => ({ ...block, ...extra })),
});

beforeEach(() => setActivePinia(createPinia()));
afterEach(() => {
  document.body.innerHTML = "";
});

describe("copy and trash at a block's row (0.17.1)", () => {
  it("stand before the ⋮, say what they do and do what its lines do", async () => {
    const { wrapper, buttons, changes } = setup({
      adapt: withBlock({ title: "Warten", chips: [] }),
    });

    expect(buttons().map((button) => button.attributes("title"))).toEqual([
      de.flow.block.duplicate,
      de.flow.block.remove,
      de.flow.block.menuLabel,
    ]);
    for (const button of buttons()) {
      expect(button.attributes("aria-label")).toBe(button.attributes("title"));
    }
    await buttons()[0]?.trigger("click");
    await buttons()[1]?.trigger("click");
    // "„…“ gelöscht" names the block as its row does
    const name = wrapper.find('[data-block-id="actions.1"] .flow-block__title').text();
    expect(name).not.toBe("");
    expect(changes()).toEqual([
      { type: "duplicate", listPath: ["actions"], index: 1 },
      { type: "remove", listPath: ["actions"], index: 1, name },
    ]);
  });

  it("are not there in a flow that is only read", () => {
    expect(setup({ isEditable: false }).buttons()).toHaveLength(0);
  });

  it("have no copy where the ⋮ has none: a blueprint's place for own steps", () => {
    const { buttons } = setup({ adapt: withBlock({ slot: "steps" } as Partial<DisplayBlock>) });

    expect(buttons().map((button) => button.attributes("data-block-button"))).not.toContain(
      "duplicate",
    );
  });

  it("say on the trash what goes along, read only once the pointer is there", async () => {
    const removeNote = vi.fn<(part: { id: string }) => string | null>(() => "„Lampe“ geht mit.");
    const { group, buttons } = setup({ removeNote });
    expect(removeNote).not.toHaveBeenCalled();

    await group().trigger("pointerenter");

    const title = buttons()[1]?.attributes("title");
    expect(title).toContain("„Lampe“ geht mit.");
    expect(buttons()[1]?.attributes("aria-label")).toBe(title);
  });
});
