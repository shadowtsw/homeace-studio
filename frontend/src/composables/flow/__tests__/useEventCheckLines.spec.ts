// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { describe, expect, it } from "vitest";
import { defineComponent, ref, type ComputedRef } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { DisplayBlock, DisplayFlow, EntityOption } from "@/types/editor";

import { useEventCheckLines } from "../useEventCheckLines";

const ENTITY = "event.dimmer_action";

function block(id: string, section: DisplayBlock["section"], raw: unknown): DisplayBlock {
  return {
    id,
    section,
    icon: "",
    title: "",
    chips: [],
    defaults: [],
    branches: [],
    position: { listPath: [], index: 0, count: 0 },
    isDisabled: false,
    addable: [],
    isUnknown: false,
    raw,
  };
}

const dimmer = {
  entityId: ENTITY,
  name: "Dimmer Action",
  shortName: "Action",
  domain: "event",
  state: "t",
  unit: null,
  deviceClass: "button",
  eventType: "press_release",
  eventValues: { button: "on" },
  options: null,
  deviceId: null,
  deviceName: null,
  areaId: null,
  areaName: null,
  labels: [],
  labelIds: [],
  isHidden: false,
  isDisabled: false,
  categoryPath: null,
  isInRegistry: true,
} satisfies EntityOption;

const trigger = (id?: string) => ({
  trigger: "event.received",
  target: { entity_id: ENTITY },
  options: { event_type: ["press_release"] },
  ...(id ? { id } : {}),
});
const check = (value: string) => ({
  if: [
    { condition: "trigger", id: "Remote" },
    { condition: "state", entity_id: ENTITY, attribute: "button", state: value },
  ],
  // oxlint-disable-next-line unicorn/no-thenable
  then: [],
});

function linesOf(flow: DisplayFlow, entities: EntityOption[] = [dimmer]): Map<string, string> {
  let lines!: ComputedRef<Map<string, string>>;
  const pinia = createPinia();
  setActivePinia(pinia);
  useLookupsStore().entities = entities;
  mount(
    defineComponent({
      setup() {
        lines = useEventCheckLines({ flow: ref(flow) });
        return () => null;
      },
    }),
    { global: { plugins: [pinia, createI18n({ legacy: false, locale: "de", messages: { de } })] } },
  );
  return lines.value;
}

const flowWith = (triggers: DisplayBlock[], actions: DisplayBlock[] = []): DisplayFlow => ({
  mode: "single",
  triggers,
  conditions: [],
  actions,
  add: {
    triggers: { section: "trigger", listPath: ["triggers"] },
    conditions: { section: "condition", listPath: ["conditions"] },
    actions: { section: "action", listPath: ["actions"] },
  },
});

describe("the line under an event trigger (0.17.0, Fund 18)", () => {
  it("names what Dann checks", () => {
    const flow = flowWith(
      [block("triggers.0", "trigger", trigger("Remote"))],
      [block("actions.0", "action", check("up")), block("actions.1", "action", check(""))],
    );

    expect(linesOf(flow).get("triggers.0")).toBe(
      "Kommt bei jedem „button“. Geprüft in „Dann“: up; ….",
    );
  });

  it("says it comes for every value, and the last one, when nothing checks it", () => {
    const flow = flowWith([block("triggers.0", "trigger", trigger())]);

    expect(linesOf(flow).get("triggers.0")).toBe(
      "Gilt für jedes „button“; welches, steht im Attribut „button“ (zuletzt on). Prüfen kann es ein Wenn / Dann in „Dann“.",
    );
  });

  it("says nothing for a switch that sends only its kind", () => {
    const somrig = { ...dimmer, eventValues: undefined };
    const flow = flowWith([block("triggers.0", "trigger", trigger())]);

    expect(linesOf(flow, [somrig]).size).toBe(0);
  });
});
