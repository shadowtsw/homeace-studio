// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import { createI18n } from "vue-i18n";

import type { BlockChip, DisplayBlock } from "@/types/editor";

import FlowBlock from "../FlowBlock.vue";
import { FLOW_EDITING, type FlowEditing } from "../flowEditing";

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

function setup({ isEditable }: { isEditable: boolean }) {
  const openEditor = vi.fn<FlowEditing["openEditor"]>();
  const editing: FlowEditing = {
    isEditable: ref(isEditable),
    openEditor,
    openAddMenu: () => undefined,
    openBlockMenu: () => undefined,
    openTypePicker: () => undefined,
    dropHoverKey: ref(null),
    dropOpenKeys: ref(new Set<string>()),
  };
  const wrapper = mount(FlowBlock, {
    props: { block, isTechnicalDetailsVisible: false },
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

    expect(buttons.map((button) => button.text())).toEqual(["for0 s", "offsetKein Versatz"]);
    expect(buttons.map((button) => button.attributes("data-path"))).toEqual([
      "triggers.0.options.for",
      "triggers.0.options.offset",
    ]);
    // The sentence above stays as it was
    const all = wrapper.findAll("button.flow-block-chip");
    expect(all[0]?.text()).toBe("behaviorErstes");

    await buttons[1]?.trigger("click");
    expect(openEditor).toHaveBeenCalledWith({
      edit: block.defaults[1]?.edit,
      anchor: buttons[1]?.element,
    });
  });

  it("leaves it out where nothing can be changed", () => {
    const { wrapper } = setup({ isEditable: false });

    expect(wrapper.find(".flow-block__defaults").exists()).toBe(false);
    expect(wrapper.text()).toContain("Erstes");
    expect(wrapper.text()).not.toContain("Kein Versatz");
  });
});
