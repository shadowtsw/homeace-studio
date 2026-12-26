// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { describe, expect, it } from "vitest";
import { computed, defineComponent, ref } from "vue";
import { createI18n } from "vue-i18n";

import { FLOW_TEMPLATES } from "@/composables/flow/flowEditing";
import de from "@/locales/de";
import { useEditorStore } from "@/stores/editorStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useSettingsStore } from "@/stores/settingsStore";
import type { DisplayBlock, DisplayFlow, EntityOption } from "@/types/editor";

import { useEventCheckLines } from "../useEventCheckLines";

const MOTION = "binary_sensor.terrace_motion";
const DIMMER = "event.hall_dimmer_action";
const FORMULA = "Eine Formel liest sie, darum bleibt sie.";
const SHARED = "Ein weiterer Auslöser hat dieselbe ID, darum bleibt sie.";
const READS = ["{{ trigger.id }}"];

const entity = (entityId: string, extra: Partial<EntityOption> = {}): EntityOption =>
  ({
    entityId,
    name: entityId,
    domain: entityId.split(".")[0],
    state: "off",
    options: null,
    deviceName: null,
    labels: [],
    labelIds: [],
    ...extra,
  }) as EntityOption;

const block = (index: number, raw: Record<string, unknown>, count: number): DisplayBlock => ({
  id: `triggers.${index}`,
  section: "trigger",
  icon: "",
  title: "",
  chips: [],
  defaults: [],
  branches: [],
  position: { listPath: ["triggers"], index, count },
  isDisabled: false,
  addable: [],
  isUnknown: false,
  raw,
});

const flowOf = (...raws: Record<string, unknown>[]): DisplayFlow => ({
  mode: "single",
  triggers: raws.map((raw, index) => block(index, raw, raws.length)),
  conditions: [],
  actions: [],
  add: {
    triggers: { section: "trigger", listPath: ["triggers"] },
    conditions: { section: "condition", listPath: ["conditions"] },
    actions: { section: "action", listPath: ["actions"] },
  },
});

const motion = (id: string, extra: Record<string, unknown> = { to: "off" }) => ({
  trigger: "state",
  entity_id: MOTION,
  id,
  ...extra,
});

/** The lines under the triggers, with these formulas provided as the automation editor does. */
function linesOf(flow: DisplayFlow, templates: string[] | null): (string | undefined)[] {
  let texts: (string | undefined)[] = [];
  const pinia = createPinia();
  setActivePinia(pinia);
  useLookupsStore().entities = [
    entity(MOTION),
    entity(DIMMER, {
      deviceName: "Hall dimmer",
      eventType: "hold",
      eventValues: { button: "up" },
      attributeValues: { event_type: ["press", "hold"] },
    }),
  ];
  // HA's words for states are there (`knownStates` waits for them)
  const words = { states: { binary_sensor: { on: "Erkannt", off: "Frei" } }, attributes: {} };
  useEditorStore().catalogs = { [useSettingsStore().locale]: words } as never;
  const provide = templates ? { [FLOW_TEMPLATES as symbol]: computed(() => templates) } : {};
  mount(
    defineComponent({
      setup() {
        const { lines } = useEventCheckLines({ flow: ref(flow) });
        texts = flow.triggers.map((item) => lines.value.get(item.id)?.text);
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
  return texts;
}

describe("useEventCheckLines: an ID kept at another trigger says why (0.17.3)", () => {
  it("names the old value when a formula reads the ID", () => {
    expect(linesOf(flowOf(motion("Terrace motion · on")), READS)).toEqual([
      `Die ID nennt noch „on“. ${FORMULA}`,
    ]);
  });

  it("names it when another trigger has the same ID, only at the one it no longer fits", () => {
    const flow = flowOf(motion("Terrace motion · on"), motion("Terrace motion · on", { to: "on" }));

    expect(linesOf(flow, [])).toEqual([`Die ID nennt noch „on“. ${SHARED}`, undefined]);
  });

  it("names a limit and a time by their form, with the counter", () => {
    const numeric = {
      trigger: "numeric_state",
      entity_id: "sensor.t",
      above: 25,
      id: "Bad · above 20",
    };
    const time = { trigger: "time", at: "08:00:00", id: "time · 07:00:00 2" };

    expect(linesOf(flowOf(numeric, time), READS)).toEqual([
      `Die ID nennt noch „above 20“. ${FORMULA}`,
      `Die ID nennt noch „07:00:00“. ${FORMULA}`,
    ]);
  });

  it.each([
    ["the ID fits", motion("Terrace motion · off"), READS],
    ["the user's own ID names no state", motion("Küche · Licht"), READS],
    ["nothing locks it", motion("Terrace motion · on"), ["{{ trigger.to_state }}"]],
    ["the value was taken away", motion("Terrace motion · on", {}), READS],
    ["IDs do not follow here (no formulas provided)", motion("Terrace motion · on"), null],
  ])("says nothing when %s", (_, raw, templates) => {
    expect(linesOf(flowOf(raw), templates)).toEqual([undefined]);
  });

  it("gives an event trigger the same sentence for a shared ID", () => {
    const event = {
      trigger: "event.received",
      target: { entity_id: DIMMER },
      options: { event_type: ["hold"] },
      id: "Hall dimmer · press",
    };
    const [first] = linesOf(flowOf(event, { ...event, options: { event_type: ["press"] } }), []);

    expect(first).toContain(`Die ID nennt noch „press“. ${SHARED}`);
  });
});
