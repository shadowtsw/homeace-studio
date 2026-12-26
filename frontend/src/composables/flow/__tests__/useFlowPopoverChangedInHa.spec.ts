// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { defineComponent, ref } from "vue";

import { i18n } from "@/i18n";
import { useToastStore } from "@/stores/toastStore";
import type { DisplayBlock, DisplayFlow, FlowChange } from "@/types/editor";

import { useFlowPopover } from "../useFlowPopover";

/**
 * Fund 69 (Leitstand 20.12., read in the code): the value window is open while someone changes
 * the same automation in Home Assistant. "Übernehmen" writes to a place (a path), not to a block,
 * so after a block was put in front it would hit the wrong one. It refuses with a sentence instead.
 */

const block = (index: number, raw: unknown): DisplayBlock => ({
  id: `actions.${index}`,
  section: "action",
  icon: "mdi-x",
  title: "Licht an",
  chips: [],
  defaults: [],
  branches: [],
  position: { listPath: ["actions"], index, count: 2 },
  isDisabled: false,
  addable: [],
  isUnknown: false,
  raw,
});

function flowOf(raws: unknown[]): DisplayFlow {
  const at = { listPath: ["actions"], section: "action" } as never;
  return {
    mode: "single",
    triggers: [],
    conditions: [],
    actions: raws.map((raw, index) => block(index, raw)),
    add: { triggers: at, conditions: at, actions: at },
  };
}

const KITCHEN = { action: "light.turn_on", target: { entity_id: "light.kitchen" } };
const HALL = { action: "light.turn_on", target: { entity_id: "light.hall" } };
const NOTIFY = { action: "notify.phone", data: { message: "Hallo" } };

function setup(flow: DisplayFlow) {
  const changes: FlowChange[] = [];
  const shown = ref<DisplayFlow | null>(flow);
  const holder: { popover?: ReturnType<typeof useFlowPopover> } = {};
  const Host = defineComponent({
    setup() {
      holder.popover = useFlowPopover({
        catalog: ref(null),
        isTechnicalDetailsVisible: ref(false),
        onChange: (change) => changes.push(change),
        flow: shown,
        flowFromHa: shown,
      });
      return () => null;
    },
  });
  mount(Host, { global: { plugins: [i18n] } });
  if (!holder.popover) throw new Error("no popover");
  return { popover: holder.popover, changes, shown };
}

const brightnessOfHall = {
  path: ["actions", 1, "data", "brightness_pct"],
  title: "Helligkeit",
  editor: { type: "values" as const },
  value: 50,
  isRemovable: true,
};

describe("the value window while HA changes the flow (Fund 69)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("writes nothing when a block was put in front meanwhile, and says why", () => {
    const { popover, changes, shown } = setup(flowOf([KITCHEN, HALL]));
    popover.openEditor({ edit: brightnessOfHall, anchor: document.body });

    // In HA someone puts a step in front: "actions.1" is the kitchen light now
    shown.value = flowOf([NOTIFY, KITCHEN, HALL]);
    popover.apply({ value: 80 });

    expect(changes).toEqual([]);
    expect(popover.openEdit.value).toBeNull();
    const toasts = useToastStore().toasts.map((toast) => toast.text);
    expect(toasts).toEqual([i18n.global.t("flow.edit.changedInHa")]);
  });

  it("refuses a pick in a block's menu the same way (it would delete the wrong block)", () => {
    const { popover, changes, shown } = setup(flowOf([KITCHEN, HALL]));
    const hall = shown.value?.actions[1];
    if (!hall) throw new Error("no block");
    popover.blockMenus.openBlockMenu({ block: hall, anchor: document.body });

    shown.value = flowOf([NOTIFY, KITCHEN, HALL]);
    popover.apply({ value: "remove" });

    expect(changes).toEqual([]);
    expect(useToastStore().toasts).toHaveLength(1);
  });

  it("writes as always when HA only sent the same flow again, its keys in another order", () => {
    const { popover, changes, shown } = setup(flowOf([KITCHEN, HALL]));
    popover.openEditor({ edit: brightnessOfHall, anchor: document.body });

    shown.value = flowOf([
      KITCHEN,
      { target: { entity_id: "light.hall" }, action: "light.turn_on" },
    ]);
    popover.apply({ value: 80 });

    expect(changes).toEqual([
      { type: "set", path: ["actions", 1, "data", "brightness_pct"], value: 80 },
    ]);
    expect(useToastStore().toasts).toEqual([]);
  });

  it("checks nothing where only the page changes the flow (an own blueprint's draft)", () => {
    const changes: FlowChange[] = [];
    const shown = ref<DisplayFlow | null>(flowOf([KITCHEN, HALL]));
    const holder: { popover?: ReturnType<typeof useFlowPopover> } = {};
    const Host = defineComponent({
      setup() {
        holder.popover = useFlowPopover({
          catalog: ref(null),
          isTechnicalDetailsVisible: ref(false),
          onChange: (change) => changes.push(change),
          flow: shown,
        });
        return () => null;
      },
    });
    mount(Host, { global: { plugins: [i18n] } });
    holder.popover?.openEditor({ edit: brightnessOfHall, anchor: document.body });

    shown.value = flowOf([KITCHEN, { ...HALL, alias: "Flur" }]);
    holder.popover?.apply({ value: 80 });

    expect(changes).toHaveLength(1);
  });
});
