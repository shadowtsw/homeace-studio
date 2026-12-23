// @vitest-environment jsdom
import { mount, type DOMWrapper } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import { DRAG_KIND, useDragSession } from "@/composables/dragDrop/useDragSession";
import { addButtonOf } from "@/composables/dragDrop/useEntityChoices";
import { usePlainEntityDrag } from "@/composables/dragDrop/usePlainEntityDrag";
import de from "@/locales/de";
import type { EditorCatalog, EntityOption, Flow } from "@/types/editor";
import { toDisplayFlow, type FlowTexts } from "@/utils/flow/toDisplayFlow";

import FlowView from "../FlowView.vue";

// jsdom lays nothing out, so it watches neither sizes nor media, and scrolls nowhere
window.ResizeObserver = class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};
window.matchMedia = (query: string) =>
  ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }) as unknown as MediaQueryList;
window.CSS ??= {} as typeof CSS;
window.CSS.escape ??= (value: string) => value;

const catalog = {
  triggers: {},
  conditions: {},
  actions: {
    "light.turn_on": { name: "Einschalten", fields: {} },
    "input_text.set_value": { name: "Wert festlegen", fields: {} },
  },
} as unknown as EditorCatalog;

const texts = {
  titles: { if: "Wenn / Dann", or: "Oder", wait: "Warten bis", choose: "Auswählen" },
  labels: {
    if: "Wenn",
    thenBranch: "Dann",
    until: "Bis",
    option: "Option",
    optionConditions: "Bedingungen",
    optionActions: "Aktionen",
  },
  choices: {},
  entity: "Entität",
} as unknown as FlowTexts;

function entity(entityId: string, overrides: Partial<EntityOption> = {}): EntityOption {
  return {
    entityId,
    name: entityId,
    shortName: entityId,
    domain: entityId.split(".")[0] ?? "",
    state: "off",
    unit: null,
    deviceClass: null,
    options: null,
    deviceId: null,
    deviceName: null,
    areaId: null,
    areaName: null,
    labels: [],
    categoryPath: null,
    isInRegistry: true,
    labelIds: [],
    isHidden: false,
    isDisabled: false,
    ...overrides,
  };
}

const motion = entity("binary_sensor.flur", { deviceClass: "motion" });
const light = entity("light.flur");
const scene = entity("scene.abend");

function setup(actions: unknown[]) {
  const flow: Flow = {
    entityId: "automation.test",
    kind: "automation",
    config: { triggers: [], conditions: [], actions },
    entityNames: {},
    isEditable: true,
  };
  const wrapper = mount(FlowView, {
    props: {
      entityId: flow.entityId,
      flow: toDisplayFlow({ flow, catalog, texts }),
      kind: "automation",
      isLoading: false,
      hasError: false,
      isEditable: true,
      isTechnicalDetailsVisible: false,
      catalog,
      areaId: null,
    },
    global: {
      plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
      stubs: { teleport: true },
    },
    attachTo: document.body,
  });
  /** The branch whose label reads so: "Wenn", "Dann" … */
  const branch = (label: string): DOMWrapper<Element> =>
    wrapper
      .findAll(".flow-block__branch")
      .find((item) => item.find(".flow-block__branch-label").text() === label)!;
  /** The pointer over the element: whether the chip says a drop fits there. */
  const over = async (target: DOMWrapper<Element>): Promise<boolean> => {
    const status = session.overElement(target.element, 0, 0);
    await wrapper.vm.$nextTick();
    return status?.isOk === true;
  };
  const drop = async (target: DOMWrapper<Element>): Promise<void> => {
    session.overElement(target.element, 0, 0);
    session.release();
    await wrapper.vm.$nextTick();
  };

  return {
    wrapper,
    branch,
    /** One of the two lists of an option: its conditions or its actions (Fund 40). */
    list: (section: "condition" | "action") =>
      wrapper.find(`.flow-branches__list[data-branch-list="${section}"]`),
    over,
    drop,
    sign: (section: "when" | "if" | "then") => wrapper.find(`.flow-view__section--${section}`),
    signText: (section: "when" | "if" | "then") =>
      wrapper.find(`.flow-view__section--${section} .flow-view__drop-sign`).text(),
    pick: async (text: string) => {
      const item = wrapper.findAll(".choice-list__item").find((option) => option.text() === text);
      await item?.trigger("click");
    },
    changes: () => wrapper.emitted("change")?.map(([change]) => change) ?? [],
  };
}

const drag = usePlainEntityDrag();
const session = useDragSession();

/** Grabs the entity in the list, as its row does. */
function start(option: EntityOption): void {
  drag.start(option);
  session.begin({
    kind: DRAG_KIND.entity,
    id: option.entityId,
    ids: [option.entityId],
    look: { icon: null, fallback: "mdi-help", tone: "", name: option.shortName },
    onEnd: drag.end,
  });
}

beforeEach(() => setActivePinia(createPinia()));
afterEach(() => {
  session.cancel();
  drag.end();
  document.body.innerHTML = "";
});

// oxlint-disable-next-line unicorn/no-thenable
const IF = { if: [{ condition: "state", entity_id: "sun.sun", state: "x" }], then: [] };

describe("dropping an entity into a list of another kind (F20)", () => {
  it("takes a sensor as a condition of a Wenn block, although 'Dann' cannot use it", async () => {
    const { wrapper, branch, over, drop, sign, signText, pick, changes } = setup([IF]);
    start(motion);
    await wrapper.vm.$nextTick();

    // The section is not dimmed: something inside takes it, and that is marked; no sign yet, only the
    // section under the pointer shows one
    expect(sign("then").classes()).toContain("flow-view__section--drop-inside");
    expect(sign("then").find(".flow-view__drop-sign").exists()).toBe(false);
    expect(branch("Wenn").classes()).toContain("flow-block__branch--open");
    expect(branch("Dann").classes()).not.toContain("flow-block__branch--open");

    // Over "Dann" the chip says in grey why, and the section under the pointer says the same words
    expect(await over(branch("Dann"))).toBe(false);
    expect(session.status.value).toMatchObject({ text: de.flow.drop.sign.inside, isOk: false });
    expect(signText("then")).toBe(de.flow.drop.sign.inside);
    // Same words, same colour: grey with the no-symbol, like the card (not "coloured = fits here")
    const sectionSign = () => sign("then").find(".flow-view__drop-sign");
    expect(sectionSign().classes()).toContain("flow-view__drop-sign--no");

    expect(await over(branch("Wenn"))).toBe(true);
    expect(branch("Wenn").classes()).toContain("flow-block__branch--drop");
    // Only the Wenn lights up; "Dann" itself still cannot use a sensor
    expect(sign("then").classes()).not.toContain("flow-view__section--drop-ok");
    expect(session.status.value).toMatchObject({ isOk: true, isSingle: true });
    expect(session.status.value?.text).toContain("neue Bedingung in „Wenn“");
    // Over the open branch the card and the section sign agree: coloured, the same words
    expect(signText("then")).toBe(session.status.value?.text);
    expect(sectionSign().classes()).not.toContain("flow-view__drop-sign--no");

    // Back over the mode bar, outside any section: no section shows a sign
    await over(wrapper.find(".flow-view__bar"));
    expect(session.status.value).toBeNull();
    expect(sign("then").find(".flow-view__drop-sign").exists()).toBe(false);

    await drop(branch("Wenn"));
    await pick("Keine Bewegung");
    expect(changes()).toEqual([
      {
        type: "insert",
        listPath: ["actions", 0, "if"],
        item: { condition: "state", entity_id: "binary_sensor.flur", state: "off" },
      },
    ]);
  });

  it("still refuses what can be no condition, and says why", async () => {
    const { wrapper, branch, over, sign } = setup([IF]);
    start(scene);
    await wrapper.vm.$nextTick();

    // A scene is an action, so it fits "Dann", but there is nothing to check about it
    expect(branch("Wenn").classes()).not.toContain("flow-block__branch--open");
    expect(await over(branch("Wenn"))).toBe(false);
    expect(sign("if").classes()).toContain("flow-view__section--drop-no");
  });

  it("dims a section without such a list, as before", async () => {
    const { wrapper, sign, signText } = setup([{ delay: "00:00:05" }]);
    start(motion);
    await wrapper.vm.$nextTick();

    // No sign on the way, not even "does not fit here": only under the pointer
    expect(sign("then").classes()).toContain("flow-view__section--drop-no");
    expect(sign("then").find(".flow-view__drop-sign").exists()).toBe(false);

    session.overElement(sign("then").find(".flow-view__blocks").element, 0, 0);
    await wrapper.vm.$nextTick();
    expect(signText("then")).toBe(de.flow.drop.why.sensor);
  });

  it("takes it as a trigger where a wait is for one", async () => {
    const { wrapper, branch, over, drop, pick, changes } = setup([{ wait_for_trigger: [] }]);
    start(motion);
    await wrapper.vm.$nextTick();

    expect(await over(branch("Bis"))).toBe(true);
    await drop(branch("Bis"));
    await pick("Bewegung erkannt");
    expect(changes()).toEqual([
      {
        type: "insert",
        listPath: ["actions", 0, "wait_for_trigger"],
        item: { trigger: "state", entity_id: "binary_sensor.flur", to: "on" },
      },
    ]);
  });

  it("lights up the list of an option that takes it, each with its own words (Fund 40)", async () => {
    const { wrapper, list, over } = setup([{ choose: [{ conditions: [], sequence: [] }] }]);
    start(motion);
    await wrapper.vm.$nextTick();

    // A sensor is no action: only the conditions take it, marked as another kind inside "Dann"
    expect(list("condition").classes()).toContain("flow-block__branch--open");
    expect(list("action").classes()).not.toContain("flow-block__branch--open");
    expect(await over(list("action"))).toBe(false);
    expect(await over(list("condition"))).toBe(true);
    expect(list("condition").classes()).toContain("flow-block__branch--drop");
    expect(session.status.value?.text).toContain("neue Bedingung in „Option 1 · Bedingungen“");
  });

  const textInput = entity("input_text.gruss", { state: "Willkommen" });
  const script = entity("script.gute_nacht");
  const IN_OPTION = ["actions", 0, "choose", 0];
  // Owner 18.12.: a text field dropped on "Bedingungen" became "Wert festlegen" (Fund 40)
  it.each([
    {
      what: "a text input on Bedingungen: a check of its value",
      dragged: textInput,
      section: "condition" as const,
      choice: null,
      change: {
        listPath: [...IN_OPTION, "conditions"],
        item: { condition: "state", entity_id: "input_text.gruss", state: "Willkommen" },
      },
    },
    {
      what: "a text input on Aktionen: its value set",
      dragged: textInput,
      section: "action" as const,
      choice: null,
      change: {
        listPath: [...IN_OPTION, "sequence"],
        item: { action: "input_text.set_value", target: { entity_id: "input_text.gruss" } },
      },
    },
    {
      what: "a light on Bedingungen: is it on",
      dragged: light,
      section: "condition" as const,
      choice: de.flow.drop.choice.isOn,
      change: {
        listPath: [...IN_OPTION, "conditions"],
        item: { condition: "state", entity_id: "light.flur", state: "on" },
      },
    },
    {
      what: "a light on Aktionen: switch it on",
      dragged: light,
      section: "action" as const,
      choice: null,
      change: {
        listPath: [...IN_OPTION, "sequence"],
        item: { action: "light.turn_on", target: { entity_id: "light.flur" } },
      },
    },
    {
      what: "a script on Bedingungen: is it running",
      dragged: script,
      section: "condition" as const,
      choice: de.flow.drop.choice.isOn,
      change: {
        listPath: [...IN_OPTION, "conditions"],
        item: { condition: "state", entity_id: "script.gute_nacht", state: "on" },
      },
    },
    {
      what: "a script on Aktionen: run it",
      dragged: script,
      section: "action" as const,
      // Without "script.turn_on" in the catalog, running it is the one choice and goes in at once
      choice: null,
      change: { listPath: [...IN_OPTION, "sequence"], item: { action: "script.gute_nacht" } },
    },
  ])("puts $what", async ({ dragged, section, choice, change }) => {
    const { wrapper, list, over, drop, pick, changes } = setup([
      { choose: [{ conditions: [], sequence: [] }] },
    ]);
    start(dragged);
    await wrapper.vm.$nextTick();

    expect(await over(list(section))).toBe(true);
    await drop(list(section));
    if (choice) await pick(choice);
    expect(changes()).toEqual([{ type: "insert", ...change }]);
  });

  it("shows what is also often used below the obvious triggers, with a heading (F22)", async () => {
    const { wrapper, drop, pick, changes } = setup([]);
    start(motion);
    await wrapper.vm.$nextTick();
    await drop(wrapper.find(".flow-view__section--when > .flow-view__blocks"));

    const list = wrapper.find(".choice-list__items");
    expect([...list.element.children].map((child) => child.textContent?.trim())).toEqual([
      de.flow.drop.choice.motionOn,
      de.flow.drop.choice.motionOff,
      de.flow.drop.common,
      `${de.flow.drop.choice.stateChanges}${de.flow.drop.choice.stateChangesSub}`,
      "Keine Bewegung seit 5 Minuten",
    ]);

    await pick("Keine Bewegung seit 5 Minuten");
    expect(changes()).toMatchObject([{ item: { to: "off", for: { minutes: 5 } } }]);
  });

  it("opens the menus at the list's own „+ Aktion“, not at „+ Sonst“ of a block in it (review F1)", () => {
    const { wrapper } = setup([IF]);
    const list = wrapper.find(".flow-view__section--then > .flow-view__blocks").element;
    // The Wenn block in the list offers „+ Sonst“ before the list's own button in the DOM
    expect(list.querySelector("[data-branch-add]")).not.toBeNull();

    const anchor = addButtonOf(list as HTMLElement);
    expect(anchor.hasAttribute("data-branch-add")).toBe(false);
    expect(anchor.textContent).toContain(de.flow.add.action);
  });

  it("asks 'Wohin genau?' only about lists of the section's own kind", async () => {
    const { wrapper, drop } = setup([IF]);
    start(light);
    await wrapper.vm.$nextTick();
    await drop(wrapper.find(".flow-view__section--then > .flow-view__blocks"));

    expect(wrapper.findAll(".choice-list__item").map((item) => item.text())).toEqual([
      expect.stringContaining("Am Ende"),
      expect.stringContaining("Dann"),
    ]);
  });
});
