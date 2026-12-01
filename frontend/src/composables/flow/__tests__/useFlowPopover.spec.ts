// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { defineComponent, ref } from "vue";

import { i18n } from "@/i18n";
import type { ChipEdit, FlowChange } from "@/types/editor";

import { useFlowPopover } from "../useFlowPopover";

function setup(edit: Partial<ChipEdit>) {
  const changes: FlowChange[] = [];
  const holder: { popover?: ReturnType<typeof useFlowPopover> } = {};
  const Host = defineComponent({
    setup() {
      holder.popover = useFlowPopover({
        catalog: ref(null),
        isTechnicalDetailsVisible: ref(false),
        onChange: (change) => changes.push(change),
      });
      return () => null;
    },
  });
  mount(Host, { global: { plugins: [i18n] } });
  if (!holder.popover) throw new Error("no popover");

  holder.popover.openEditor({
    edit: {
      path: ["triggers", 0, "to"],
      title: "zu",
      editor: { type: "values" },
      value: "on",
      isRemovable: true,
      ...edit,
    },
    anchor: document.body,
  });

  return { popover: holder.popover, changes };
}

describe("useFlowPopover", () => {
  it("sets the value where the chip has it", () => {
    const { popover, changes } = setup({});

    popover.apply({ value: "off" });
    expect(changes).toEqual([{ type: "set", path: ["triggers", 0, "to"], value: "off" }]);
    expect(popover.openEdit.value).toBeNull();
  });

  it("moves it to another field: HA takes only one of 'to' and 'not_to'", () => {
    const { popover, changes } = setup({});

    popover.apply({ value: ["on"], path: ["triggers", 0, "not_to"] });
    expect(changes).toEqual([
      { type: "set", path: ["triggers", 0, "not_to"], value: ["on"] },
      { type: "set", path: ["triggers", 0, "to"], value: undefined },
    ]);
  });

  it("takes nothing away when the new value replaces all of the old one", () => {
    // A fixed time instead of a helper with an offset
    const { popover, changes } = setup({ path: ["triggers", 0, "at", "entity_id"] });

    popover.apply({ value: "07:00:00", path: ["triggers", 0, "at"] });
    expect(changes).toEqual([{ type: "set", path: ["triggers", 0, "at"], value: "07:00:00" }]);
  });

  it("wraps a value that is only a part of what the config gets", () => {
    const wrap = (offset: unknown) => ({ entity_id: "input_datetime.wecker", offset });
    const { popover, changes } = setup({ path: ["triggers", 0, "at"], value: undefined, wrap });

    popover.apply({ value: "-00:05:00" });
    expect(changes).toEqual([
      {
        type: "set",
        path: ["triggers", 0, "at"],
        value: { entity_id: "input_datetime.wecker", offset: "-00:05:00" },
      },
    ]);
  });

  it("asks the wrapper as well when the value goes: the rest stays", () => {
    const path = ["triggers", 0, "at"];
    const wrap = (offset: unknown) => (offset === undefined ? "input_datetime.wecker" : {});
    const { popover, changes } = setup({ path, value: "-00:05:00", wrap });

    popover.apply({ value: undefined });
    expect(changes).toEqual([{ type: "set", path, value: "input_datetime.wecker" }]);
  });
});
