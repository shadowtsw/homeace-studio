// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { useEventValuesStore } from "@/stores/eventValuesStore";
import { useToastStore } from "@/stores/toastStore";
import type { DisplayFlow, EntityOption, FlowChange } from "@/types/editor";

import { useEventValueMenu } from "../useEventValueMenu";

const fetchEventValues = vi.fn<(entityId: string) => Promise<unknown>>();
vi.mock("@/services/editorService", () => ({
  fetchEventValues: (entityId: string) => fetchEventValues(entityId),
}));

const dimmer: EntityOption = {
  entityId: "event.dimmer_action",
  name: "Living room dimmer Action",
  shortName: "Action",
  domain: "event",
  state: "2026-12-14T09:00:00Z",
  unit: null,
  deviceClass: "button",
  eventType: "press_release",
  eventValues: { button: "on" },
  options: null,
  attributeValues: { event_type: ["press", "press_release"] },
  deviceId: "dimmer",
  deviceName: "Living room dimmer",
  areaId: null,
  areaName: null,
  labels: [],
  labelIds: [],
  isHidden: false,
  isDisabled: false,
  categoryPath: null,
  isInRegistry: true,
};

const history = {
  entityId: "event.dimmer_action",
  days: 10,
  isTrimmed: false,
  types: [
    {
      eventType: "press_release",
      keys: ["button"],
      values: [{ button: "on" }, { button: "up" }],
      count: 5,
    },
  ],
};

const emptyFlow: DisplayFlow = {
  mode: "single",
  triggers: [],
  conditions: [],
  actions: [],
  add: {
    triggers: { section: "trigger", listPath: ["triggers"] },
    conditions: { section: "condition", listPath: ["conditions"] },
    actions: { section: "action", listPath: ["actions"] },
  },
};

function within(): ReturnType<typeof useEventValueMenu> {
  let result!: ReturnType<typeof useEventValueMenu>;
  const pinia = createPinia();
  setActivePinia(pinia);
  mount(
    defineComponent({
      setup() {
        result = useEventValueMenu();
        return () => null;
      },
    }),
    {
      global: {
        plugins: [pinia, createI18n({ legacy: false, locale: "de", messages: { de } })],
      },
    },
  );
  return result;
}

describe("useEventValueMenu (0.17.0, Fund 18)", () => {
  beforeEach(() => {
    fetchEventValues.mockReset();
  });

  it("offers what HA saw, the value to type in, every value, and how to add a missing one", async () => {
    fetchEventValues.mockResolvedValue(history);
    const menu = within();
    await useEventValuesStore().load(dimmer.entityId);

    const lines = menu.lines({ entity: dimmer, eventType: "press_release", flow: emptyFlow });

    // The owner's idea first, under the title, seen without scrolling (Leitstand 14.12.)
    expect(lines.map((line) => line.label)).toEqual([
      "Fehlt eine Taste? Drück sie jetzt, sie erscheint hier. Was schon auf die Taste hört, reagiert dabei wie immer.",
      "Nur bei button ist on",
      "Nur bei button ist up",
      "Wert selbst eintragen",
      "Bei jedem „button“",
      "Home Assistant kennt nur Werte, die schon einmal kamen (Verlauf der letzten 10 Tage).",
    ]);
    expect(lines[1]?.heading).toBe("Welches „button“? So schon gesehen:");
    expect([lines[0], lines.at(-1)].every((line) => line?.isNote)).toBe(true);
  });

  it("shows a value that comes live at once, as just come in", async () => {
    fetchEventValues.mockResolvedValue(history);
    const menu = within();
    const store = useEventValuesStore();
    await store.load(dimmer.entityId);

    store.learn([
      {
        entityId: dimmer.entityId,
        state: "t",
        unit: null,
        deviceClass: null,
        events: [
          { eventType: "press", values: { button: "off" } },
          { eventType: "press_release", values: { button: "off" } },
          { eventType: "press_release", values: { button: "up" } },
        ],
      },
    ]);
    const lines = menu.lines({ entity: dimmer, eventType: "press_release", flow: emptyFlow });
    const learned = lines.filter((line) => line.sub === "Gerade gekommen");

    expect(learned.map((line) => line.label)).toEqual(["Nur bei button ist off"]);
  });

  it("speaks of a value, not a button, when the entity sends something else", async () => {
    fetchEventValues.mockRejectedValue(new Error("no history"));
    const dial = {
      ...dimmer,
      entityId: "event.dial_action",
      eventType: "dial_rotate",
      eventValues: { direction: "right", speed: "step" },
    };
    const menu = within();
    await useEventValuesStore().load(dial.entityId);

    const lines = menu.lines({ entity: dial, eventType: "dial_rotate", flow: emptyFlow });

    expect(lines.map((line) => line.label)).toContain(
      "Den Verlauf konnte HomeAce nicht lesen; es zeigt nur, was jetzt kommt.",
    );
    expect(lines[0]?.label).toMatch(/^Fehlt ein Wert\? Lös ihn jetzt am Gerät aus/);
    expect(lines.find((line) => line.id === "later")?.sub).toBe(
      "„direction, speed“ bleibt leer („Wert fehlt“), bis du es einträgst",
    );
  });

  it("turns a pick into changes and says where they went", async () => {
    fetchEventValues.mockResolvedValue(history);
    const menu = within();
    await useEventValuesStore().load(dimmer.entityId);
    const lines = menu.lines({ entity: dimmer, eventType: "press_release", flow: emptyFlow });
    const up = lines.find((line) => line.label === "Nur bei button ist up");
    const sent: FlowChange[] = [];

    const check = menu.checkOf({ id: up?.id ?? "", entity: dimmer, eventType: "press_release" });
    expect(check).toEqual({ kind: "combo", combo: { button: "up" } });
    if (!check) return;
    menu.apply({
      flow: emptyFlow,
      entity: dimmer,
      eventType: "press_release",
      check,
      send: (change) => sent.push(change),
    });

    expect(sent.map((change) => change.type)).toEqual(["insert", "insert"]);
    expect(useToastStore().toasts.map((toast) => toast.text)).toEqual([
      "„Ereignis: press_release“ steht in „Wenn“. In „Dann“ prüft ein Wenn / Dann: button ist up. Deine Schritte kommen in sein „Dann“.",
    ]);
  });

  it("reads the history only once in a while, and not for a switch that sends only its kind", async () => {
    fetchEventValues.mockResolvedValue(history);
    const menu = within();

    menu.prepare(dimmer);
    menu.prepare(dimmer);
    menu.prepare({ ...dimmer, entityId: "event.somrig", eventValues: undefined });
    await useEventValuesStore().load(dimmer.entityId);

    expect(fetchEventValues).toHaveBeenCalledTimes(1);
  });

  it("refuses an answer that is not about this entity", async () => {
    fetchEventValues.mockResolvedValue({ ...history, entityId: "event.other" });
    within();
    const store = useEventValuesStore();

    await expect(store.load(dimmer.entityId)).resolves.toBeNull();
    expect(store.statusOf(dimmer.entityId)).toBe("failed");
  });
});
