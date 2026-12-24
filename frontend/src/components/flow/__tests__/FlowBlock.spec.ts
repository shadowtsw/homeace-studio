// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import { createI18n } from "vue-i18n";

import { FLOW_EDITING, type FlowEditing } from "@/composables/flow/flowEditing";
import type { BlockChip, DisplayBlock } from "@/types/editor";

import FlowBlock from "../FlowBlock.vue";

function chip(field: string, text: string): BlockChip {
  return {
    kind: "value",
    label: field,
    text,
    edit: {
      path: ["triggers", 0, "options", field],
      title: field,
      editor: { type: "text", isMultiline: false },
      value: text,
      isRemovable: false,
    },
  };
}

const block: DisplayBlock = {
  id: "triggers.0",
  section: "trigger",
  icon: "mdi-flash-outline",
  title: "Leuchte eingeschaltet",
  chips: [chip("behavior", "Erstes")],
  defaults: [chip("for", "0 s"), chip("offset", "Kein Versatz")],
  branches: [],
  position: { listPath: ["triggers"], index: 0, count: 1 },
  isDisabled: false,
  addable: [],
  isUnknown: false,
  raw: {},
};

/** A device action: shown, but its values are changed in HA. */
const deviceBlock: DisplayBlock = {
  ...block,
  id: "actions.0",
  section: "action",
  icon: "mdi-devices",
  title: "Bed Light einschalten",
  chips: [
    { kind: "entity", label: "Gerät", text: "Nachttisch" },
    { kind: "value", label: "Helligkeit", text: "60" },
  ],
  defaults: [],
  readOnly: "device",
  raw: { device_id: "dev_bed", domain: "light", type: "turn_on", brightness_pct: 60 },
};

function setup({
  isEditable,
  shown = block,
  isTechnicalDetailsVisible = false,
}: {
  isEditable: boolean;
  shown?: DisplayBlock;
  isTechnicalDetailsVisible?: boolean;
}) {
  const openEditor = vi.fn<FlowEditing["openEditor"]>();
  const editing: FlowEditing = {
    isEditable: ref(isEditable),
    openEditor,
    openAddMenu: () => undefined,
    openBlockMenu: () => undefined,
    openTypePicker: () => undefined,
    blockButtons: { optionsOf: () => [], pick: () => undefined },
    dropHoverKey: ref(null),
    dropOpenKeys: ref(new Set<string>()),
    describingId: ref(null),
    describe: () => undefined,
    stopDescribing: () => undefined,
    addBranch: () => undefined,
    openBranchMenu: () => undefined,
  };
  const wrapper = mount(FlowBlock, {
    props: { block: shown, isTechnicalDetailsVisible },
    global: {
      plugins: [
        createI18n({ legacy: false, locale: "de", missingWarn: false, fallbackWarn: false }),
      ],
      provide: { [FLOW_EDITING as symbol]: editing },
    },
  });

  return { wrapper, openEditor };
}

describe("FlowBlock", () => {
  it("shows what is at HA's default in a line of its own, each to be clicked (F23)", async () => {
    const { wrapper, openEditor } = setup({ isEditable: true });
    const line = wrapper.get(".flow-block__defaults");
    const buttons = line.findAll("button");

    expect(buttons.map((button) => button.text())).toEqual(["for 0 s", "offset Kein Versatz"]);
    expect(buttons.map((button) => button.attributes("data-path"))).toEqual([
      "triggers.0.options.for",
      "triggers.0.options.offset",
    ]);
    // The sentence above stays as it was
    const all = wrapper.findAll("button.flow-block-chip");
    expect(all[0]?.text()).toBe("behavior Erstes");

    await buttons[1]?.trigger("click");
    expect(openEditor).toHaveBeenCalledWith({
      edit: block.defaults[1]?.edit,
      anchor: buttons[1]?.element,
    });
  });

  it("says in short that a device block is changed in HA, where the rest can be changed", () => {
    const { wrapper } = setup({ isEditable: true, shown: deviceBlock });

    expect(wrapper.get(".flow-block__hint").text()).toBe("flow.deviceHint");
    // Its values are no buttons; the menu (move, delete, …) stays
    expect(wrapper.findAll("button.flow-block-chip")).toHaveLength(0);
    expect(wrapper.text()).toContain("Nachttisch");
    expect(wrapper.find(".flow-block__menu").exists()).toBe(true);
    expect(wrapper.find(".flow-block__raw").exists()).toBe(false);
  });

  it("adds for a device trigger that its ID is given here (Session 109)", () => {
    const shown: DisplayBlock = {
      ...deviceBlock,
      id: "triggers.0",
      section: "trigger",
      addable: [
        {
          path: ["triggers", 0, "id"],
          title: "ID",
          editor: { type: "text", isMultiline: false },
          value: undefined,
          isRemovable: true,
          triggerId: { kind: "trigger", triggerPath: ["triggers", 0], from: "0" },
        },
      ],
    };

    const { wrapper } = setup({ isEditable: true, shown });
    expect(wrapper.get(".flow-block__hint").text()).toBe("flow.deviceTriggerHint");
    // A flow that is only read says so once above, and gives no IDs
    expect(setup({ isEditable: false, shown }).wrapper.find(".flow-block__hint").exists()).toBe(
      false,
    );
  });

  it("says why an action named by a template is only shown", () => {
    const { wrapper } = setup({
      isEditable: true,
      shown: { ...deviceBlock, readOnly: "templateAction", title: "Aktion ausführen" },
    });

    expect(wrapper.get(".flow-block__hint").text()).toBe("flow.templateActionHint");
  });

  it("says what a formula sets as a whole, and shows it (0.17.0, G3)", () => {
    const formula = "{{ {'brightness_pct': 5} }}";
    const { wrapper } = setup({
      isEditable: true,
      shown: {
        ...deviceBlock,
        readOnly: "wholePart",
        chips: [
          { kind: "value", label: "Ziel", text: "{{ raum }}", whole: "target" },
          { kind: "value", label: "Daten", text: formula, whole: "data" },
        ],
      },
    });

    expect(wrapper.text()).toContain(formula);
    expect(wrapper.get("[data-read-only-hint]").text()).toBe(
      "flow.kept.formulaOnly flow.kept.inHa",
    );
    expect(wrapper.findAll("button.flow-block-chip")).toHaveLength(0);
  });

  it("a formula for the target alone: the rest can be changed, and the line does not say read only", () => {
    const { wrapper } = setup({
      isEditable: true,
      shown: {
        ...block,
        chips: [
          ...block.chips,
          { kind: "value", label: "Ziel", text: "{{ raum }}", whole: "target" },
          { kind: "value", label: "Daten", text: "{{ a }}", whole: "data" },
          { kind: "value", label: "Daten", text: "{{ b }}", whole: "data" },
        ],
      },
    });

    expect(wrapper.get("[data-read-only-hint]").text()).toBe("flow.kept.formula flow.kept.inHa");
    expect(wrapper.findAll("button.flow-block-chip").length).toBeGreaterThan(0);
  });

  it("shows the formula of `enabled` in the quiet line, also where it is only read (G3)", () => {
    const formula = "{{ is_state('input_boolean.party', 'on') }}";
    const enabledChip: BlockChip = { kind: "value", label: "Aktiv, wenn", text: formula };
    for (const isEditable of [true, false]) {
      const { wrapper } = setup({ isEditable, shown: { ...block, enabledChip } });
      const chips = wrapper.findAll(".flow-block__defaults .flow-block-chip");
      const shown = chips.find((chip) => chip.text().includes(formula));

      expect(shown?.text()).toBe(`Aktiv, wenn ${formula}`);
      // Not to be clicked: HomeAce does not replace it
      expect(shown?.element.tagName).toBe("SPAN");
    }
  });

  it("leaves the hint out where nothing can be changed, and shows the block in the technical view", () => {
    const { wrapper } = setup({
      isEditable: false,
      shown: deviceBlock,
      isTechnicalDetailsVisible: true,
    });

    expect(wrapper.find(".flow-block__hint").exists()).toBe(false);
    expect(wrapper.get(".flow-block__raw").text()).toContain('"brightness_pct": 60');
  });

  it("leaves it out where nothing can be changed", () => {
    const { wrapper } = setup({ isEditable: false });

    expect(wrapper.find(".flow-block__defaults").exists()).toBe(false);
    expect(wrapper.text()).toContain("Erstes");
    expect(wrapper.text()).not.toContain("Kein Versatz");
  });
});
