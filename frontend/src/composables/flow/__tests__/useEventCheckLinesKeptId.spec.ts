// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { describe, expect, it } from "vitest";
import { computed, defineComponent, ref } from "vue";
import { createI18n } from "vue-i18n";

import { FLOW_TEMPLATES } from "@/composables/flow/flowEditing";
import de from "@/locales/de";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { DisplayBlock, DisplayFlow, EntityOption } from "@/types/editor";

import { useEventCheckLines } from "../useEventCheckLines";

const HALL = "event.hall_dimmer_action";
const BATH = "event.bath_dimmer_action";
const NOTE = "Eine Formel liest sie, darum bleibt sie.";

const dimmer = (entityId: string, deviceName: string): EntityOption => ({
  entityId,
  name: `${deviceName} Action`,
  shortName: "Action",
  domain: "event",
  state: "t",
  unit: null,
  deviceClass: "button",
  eventType: "hold",
  eventValues: { button: "up" },
  options: null,
  attributeValues: { event_type: ["press", "hold"] },
  deviceId: `device_${entityId}`,
  deviceName,
  areaId: null,
  areaName: null,
  labels: [],
  labelIds: [],
  isHidden: false,
  isDisabled: false,
  categoryPath: null,
  isInRegistry: true,
});

/** A flow of one trigger with this ID, of this entity and kind. */
function flowOf({
  id,
  entityId = HALL,
  kind = "hold",
}: {
  id: string;
  entityId?: string;
  kind?: string;
}) {
  const raw = {
    trigger: "event.received",
    target: { entity_id: entityId },
    options: { event_type: [kind] },
    id,
  };
  const trigger: DisplayBlock = {
    id: "triggers.0",
    section: "trigger",
    icon: "",
    title: "",
    chips: [],
    defaults: [],
    branches: [],
    position: { listPath: ["triggers"], index: 0, count: 1 },
    isDisabled: false,
    addable: [],
    isUnknown: false,
    raw,
  };
  const flow: DisplayFlow = {
    mode: "single",
    triggers: [trigger],
    conditions: [],
    actions: [],
    add: {
      triggers: { section: "trigger", listPath: ["triggers"] },
      conditions: { section: "condition", listPath: ["conditions"] },
      actions: { section: "action", listPath: ["actions"] },
    },
  };
  return flow;
}

/** The line under the trigger, with these formulas provided as the automation editor does. */
function lineOf(flow: DisplayFlow, templates: string[] | null): string {
  let text = "";
  const pinia = createPinia();
  setActivePinia(pinia);
  useLookupsStore().entities = [dimmer(HALL, "Hall dimmer"), dimmer(BATH, "Bath dimmer")];
  const provide = templates ? { [FLOW_TEMPLATES as symbol]: computed(() => templates) } : {};
  mount(
    defineComponent({
      setup() {
        text = useEventCheckLines({ flow: ref(flow) }).lines.value.get("triggers.0")?.text ?? "";
        return () => null;
      },
    }),
    {
      global: {
        plugins: [pinia, createI18n({ legacy: false, locale: "de", messages: { de } })],
        provide,
      },
    },
  );
  return text;
}

const READS = ["{{ trigger.id }}"];

describe("useEventCheckLines: an ID that stays says why (0.17.0, Fund 33, owner: „ja b“)", () => {
  it("names the kind the ID still says when a formula reads it", () => {
    const text = lineOf(flowOf({ id: "Hall dimmer · press" }), READS);

    expect(text).toContain(`Die ID nennt noch „press“. ${NOTE}`);
    // In the same line as the rest, after it
    expect(text.startsWith("Gilt für jedes „button“")).toBe(true);
  });

  it("names the old device after a swap, and both when both changed", () => {
    const device = lineOf(flowOf({ id: "Hall dimmer · hold", entityId: BATH }), READS);
    const both = lineOf(flowOf({ id: "Hall dimmer · press 2", entityId: BATH }), READS);

    expect(device).toContain(`Die ID nennt noch „Hall dimmer“. ${NOTE}`);
    expect(both).toContain(`Die ID nennt noch „Hall dimmer · press“. ${NOTE}`);
  });

  it("says it also for a formula that names the ID without reading trigger.id", () => {
    const text = lineOf(flowOf({ id: "Hall dimmer · press" }), [
      "{{ is_state('input_text.last', 'Hall dimmer · press') }}",
    ]);

    expect(text).toContain(NOTE);
  });

  it("says nothing when the ID fits, is the user's own, or no formula reads it", () => {
    expect(lineOf(flowOf({ id: "Hall dimmer · hold" }), READS)).not.toContain(NOTE);
    expect(lineOf(flowOf({ id: "Mein Dimmer" }), READS)).not.toContain(NOTE);
    // "Flur" is no device of HA: a name the user chose
    expect(lineOf(flowOf({ id: "Flur · hold" }), READS)).not.toContain(NOTE);
    expect(lineOf(flowOf({ id: "Hall dimmer · press" }), ["{{ trigger.idx }}"])).not.toContain(
      NOTE,
    );
  });

  it("says nothing where nothing is renamed (an own blueprint, a place): no formulas provided", () => {
    expect(lineOf(flowOf({ id: "Hall dimmer · press" }), null)).not.toContain(NOTE);
  });
});
