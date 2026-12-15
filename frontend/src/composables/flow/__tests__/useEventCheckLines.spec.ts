// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { describe, expect, it } from "vitest";
import { defineComponent, nextTick, ref } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { useEventValuesStore } from "@/stores/eventValuesStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useToastStore } from "@/stores/toastStore";
import type { DisplayBlock, DisplayFlow, EntityOption, FlowChange } from "@/types/editor";
import { FLASH_CLASS } from "@/utils/flash";
import type { LiveState } from "@/utils/live/liveStates";

import { useEventCheckLines, type EventCheckLines } from "../useEventCheckLines";
import type { OpenMenuOptions } from "../useFlowPopover";

window.CSS ??= {} as typeof CSS;
window.CSS.escape ??= (value: string) => value;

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

type Menu = { opened: OpenMenuOptions[]; sent: FlowChange[] };

/** The lines of a flow; with `menu` given, as FlowView makes them: with the flow's menu. */
function checkLinesOf({
  flow,
  entities = [dimmer],
  menu,
  isLane,
}: {
  flow: DisplayFlow;
  entities?: EntityOption[];
  menu?: Menu;
  isLane?: boolean;
}): EventCheckLines {
  let result!: EventCheckLines;
  const pinia = createPinia();
  setActivePinia(pinia);
  useLookupsStore().entities = entities;
  const withMenu = menu
    ? {
        openMenu: (options: OpenMenuOptions) => menu.opened.push(options),
        send: (change: FlowChange) => menu.sent.push(change),
      }
    : {};
  mount(
    defineComponent({
      setup() {
        result = useEventCheckLines({ flow: ref(flow), isLane, ...withMenu });
        return () => null;
      },
    }),
    { global: { plugins: [pinia, createI18n({ legacy: false, locale: "de", messages: { de } })] } },
  );
  return result;
}

/** The texts of the lines, by block id. */
function linesOf(flow: DisplayFlow, entities: EntityOption[] = [dimmer]): Map<string, string> {
  const { lines } = checkLinesOf({ flow, entities });
  return new Map([...lines.value].map(([id, line]) => [id, line.text]));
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

describe("the link under the trigger: one more value (0.17.0, Fund 29)", () => {
  const anchor = () => document.createElement("button");
  const checked = () =>
    flowWith(
      [block("triggers.0", "trigger", trigger("Remote"))],
      [{ ...block("actions.0", "action", check("up")), position: listed(0) }],
    );
  const listed = (index: number) => ({ listPath: ["actions"], index, count: 1 });
  /** A value of the dimmer comes live, as the live updates bring it. */
  const press = (button: string) =>
    useEventValuesStore().learn([
      {
        entityId: ENTITY,
        events: [{ eventType: "press_release", values: { button } }],
      } as unknown as LiveState,
    ]);

  it("says „Weitere Taste prüfen …“ once a value is checked, „Taste“ for a button", () => {
    const menu: Menu = { opened: [], sent: [] };
    const { lines } = checkLinesOf({ flow: checked(), menu });

    expect(lines.value.get("triggers.0")?.more?.label).toBe("Weitere Taste prüfen …");
  });

  it("says „Taste prüfen …“ while nothing checks it, neutral for other values", () => {
    const dial = { ...dimmer, eventValues: { direction: "right" } };
    const flow = flowWith([block("triggers.0", "trigger", trigger())]);
    const menu: Menu = { opened: [], sent: [] };

    expect(checkLinesOf({ flow, menu }).lines.value.get("triggers.0")?.more?.label).toBe(
      "Taste prüfen …",
    );
    expect(
      checkLinesOf({ flow, menu, entities: [dial] }).lines.value.get("triggers.0")?.more?.label,
    ).toBe("Wert prüfen …");
  });

  it("has no link without the flow's menu, in a blueprint place, or for several kinds", () => {
    const menu: Menu = { opened: [], sent: [] };
    const several = {
      ...trigger("Remote"),
      options: { event_type: ["press_release", "hold"] },
    };

    expect(checkLinesOf({ flow: checked() }).lines.value.get("triggers.0")?.more).toBeUndefined();
    expect(
      checkLinesOf({ flow: checked(), menu, isLane: true }).lines.value.get("triggers.0")?.more,
    ).toBeUndefined();
    const flow = flowWith([block("triggers.0", "trigger", several)]);
    expect(checkLinesOf({ flow, menu }).lines.value.get("triggers.0")?.more).toBeUndefined();
  });

  it("has no link for a switch that sends only its kind, even with a check", () => {
    const somrig = { ...dimmer, eventValues: undefined };
    const menu: Menu = { opened: [], sent: [] };

    const line = checkLinesOf({ flow: checked(), menu, entities: [somrig] }).lines.value;
    expect(line.get("triggers.0")?.more).toBeUndefined();
  });

  it("opens the value menu of Fund 18 for this trigger; a pick adds exactly one Wenn / Dann", () => {
    const menu: Menu = { opened: [], sent: [] };
    const { lines } = checkLinesOf({ flow: checked(), menu });
    press("up");
    press("down");
    lines.value.get("triggers.0")?.more?.open(anchor());

    const [opened] = menu.opened;
    const options = typeof opened?.options === "function" ? opened.options() : [];
    const down = options.find((option) => option.label === "Nur bei button ist down");
    expect(opened?.title).toBe("Action · press_release");
    expect(down?.sub).toBe("Gerade gekommen");
    expect(options.find((option) => option.label === "Nur bei button ist up")?.sub).toBe(
      "Wird schon in „Dann“ geprüft",
    );

    opened?.onPick(down?.value ?? "");
    expect(menu.sent).toEqual([
      {
        type: "insert",
        listPath: ["actions"],
        item: {
          if: [
            { condition: "trigger", id: "Remote" },
            { condition: "state", entity_id: ENTITY, attribute: "button", state: "down" },
          ],
          // oxlint-disable-next-line unicorn/no-thenable
          then: [],
        },
      },
    ]);
  });

  it("adds nothing for a value checked already: the check flashes with a note", async () => {
    const menu: Menu = { opened: [], sent: [] };
    const { lines } = checkLinesOf({ flow: checked(), menu });
    const existing = document.createElement("div");
    existing.dataset.blockId = "actions.0";
    existing.scrollIntoView = () => undefined;
    document.body.append(existing);
    press("up");
    lines.value.get("triggers.0")?.more?.open(anchor());

    const [opened] = menu.opened;
    const options = typeof opened?.options === "function" ? opened.options() : [];
    const up = options.find((option) => option.label === "Nur bei button ist up");
    opened?.onPick(up?.value ?? "");

    expect(menu.sent).toEqual([]);
    expect(useToastStore().toasts.map((toast) => toast.text)).toEqual([
      "Diese Prüfung gibt es schon in „Dann“.",
    ]);
    await nextTick();
    expect(existing.classList.contains(FLASH_CLASS)).toBe(true);
    existing.remove();
  });
});

describe("the kinds a value of a condition is checked for (0.17.0, Fund 29)", () => {
  it("are the kinds of the trigger its Wenn / Dann asks for, else any", () => {
    const flow = flowWith(
      [block("triggers.0", "trigger", { ...trigger("Remote"), id: "Remote" })],
      [
        {
          ...block("actions.0", "action", check("up")),
          position: { listPath: ["actions"], index: 0, count: 1 },
          branches: [
            {
              label: "if",
              add: [],
              blocks: [
                {
                  ...block("actions.0.if.0", "condition", { condition: "trigger", id: "Remote" }),
                  position: { listPath: ["actions", 0, "if"], index: 0, count: 2 },
                },
                {
                  ...block("actions.0.if.1", "condition", check("up").if[1]),
                  position: { listPath: ["actions", 0, "if"], index: 1, count: 2 },
                },
              ],
            },
          ],
        },
      ],
    );
    const { typesAt } = checkLinesOf({ flow });

    expect(typesAt({ path: ["actions", 0, "if", 1, "state"], entityId: ENTITY })).toEqual([
      "press_release",
    ]);
    expect(typesAt({ path: ["actions", 0, "if", 1, "state"], entityId: "event.other" })).toBe(null);
    expect(typesAt({ path: ["conditions", 0, "state"], entityId: ENTITY })).toBe(null);
  });
});
