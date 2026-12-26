// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { defineComponent, h, inject } from "vue";
import { createI18n } from "vue-i18n";

import { FLOW_TEMPLATES } from "@/composables/flow/flowEditing";
import de from "@/locales/de";
import { useEditorStore } from "@/stores/editorStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { EntityOption, Flow, FlowChange } from "@/types/editor";
import type { Entry } from "@/types/entry";

import EntryFlowTab from "../EntryFlowTab.vue";

const entry = { entityId: "automation.hall_dimmer_copy", kind: "automation" } as Entry;
const OWN = "Hall dimmer · press";

const flow: Flow = {
  entityId: entry.entityId,
  kind: "automation",
  config: {
    triggers: [
      {
        trigger: "event.received",
        target: { entity_id: "event.hall_dimmer_action" },
        options: { event_type: ["press"] },
        id: OWN,
      },
    ],
    variables: { pressed: "{{ trigger.id }}" },
    actions: [{ condition: "trigger", id: OWN }],
  },
  entityNames: {},
  isEditable: true,
};

const entity = (entityId: string, deviceName: string) =>
  ({ entityId, name: `${deviceName} Action`, deviceName }) as EntityOption;

/** Stands in for FlowView: sends the change the chip would send, and reads what is handed down. */
let templates: unknown = null;
const FlowViewStub = defineComponent({
  name: "FlowView",
  emits: ["change"],
  setup(_, { emit }) {
    templates = inject(FLOW_TEMPLATES, null)?.value ?? null;
    const swap: FlowChange = {
      type: "set",
      path: ["triggers", 0, "target", "entity_id"],
      value: "event.bath_dimmer_action",
    };
    return () => h("button", { onClick: () => emit("change", swap) });
  },
});

function mountTab() {
  return mount(EntryFlowTab, {
    props: { entry, displayFlow: null, catalog: null, isTechnicalDetailsVisible: false },
    global: {
      plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
      stubs: { BatteryHint: true, RunOverlayBar: true, FlowView: FlowViewStub },
    },
  });
}

beforeEach(() => {
  setActivePinia(createPinia());
  templates = null;
  useLookupsStore().entities = [
    entity("event.hall_dimmer_action", "Hall dimmer"),
    entity("event.bath_dimmer_action", "Bath dimmer"),
  ];
});

describe("EntryFlowTab: what a trigger ID HomeAce gave needs (0.17.0, Fund 33)", () => {
  it("hands the automation's formulas down to the line under the trigger", () => {
    useEditorStore().flow = flow;

    mountTab();

    expect(templates).toEqual(["{{ trigger.id }}"]);
  });

  it("hands the device names to the change, so the ID follows a new device", async () => {
    const editor = useEditorStore();
    // Without the formula: one that reads the ID keeps it
    editor.flow = { ...flow, config: { ...flow.config, variables: {} } };

    await mountTab().find("button").trigger("click");

    expect(JSON.stringify(editor.editedFlow?.config)).toContain("Bath dimmer · press");
    expect(JSON.stringify(editor.editedFlow?.config)).not.toContain(OWN);
  });

  it.each<{ last?: string; sends?: Record<string, string>; state: string }>([
    { last: "press", sends: { button: "on" }, state: "up" },
    // Known to send other names only: surely no button (review N1)
    { last: "rotate", sends: { direction: "right" }, state: "" },
    // Its events bring no values at all, like a wall switch: surely no button (review N2)
    { last: "2_short_release", sends: undefined, state: "" },
    // Nothing known of it yet, no event so far: the value stays
    { last: undefined, sends: undefined, state: "up" },
  ])(
    "hands the value names in: the check empties only where the device surely lacks it ($last)",
    async ({ last, sends, state }) => {
      const editor = useEditorStore();
      const asks = { condition: "trigger", id: OWN };
      const press = {
        condition: "state",
        entity_id: "event.hall_dimmer_action",
        attribute: "button",
      };
      // HA itself names the branch of an if block "then"; this is real HA config.
      // oxlint-disable-next-line unicorn/no-thenable
      const actions = [{ if: [asks, { ...press, state: "up" }], then: [] }];
      const bath = entity("event.bath_dimmer_action", "Bath dimmer");
      useLookupsStore().entities = [{ ...bath, eventType: last, eventValues: sends }];
      editor.flow = { ...flow, config: { ...flow.config, variables: {}, actions } };

      await mountTab().find("button").trigger("click");

      const moved = { ...press, entity_id: "event.bath_dimmer_action", state };
      expect(JSON.stringify(editor.editedFlow?.config)).toContain(JSON.stringify(moved));
    },
  );

  it("hands no formulas for a flow that cannot be edited here", () => {
    useEditorStore().flow = { ...flow, isEditable: false };

    mountTab();

    expect(templates).toEqual([]);
  });
});
