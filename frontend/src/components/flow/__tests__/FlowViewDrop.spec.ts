// @vitest-environment jsdom
import { mount, type DOMWrapper } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import { usePlainEntityDrag } from "@/composables/dragDrop/usePlainEntityDrag";
import de from "@/locales/de";
import type { EditorCatalog, EntityOption, Flow } from "@/types/editor";
import { PLAIN_ENTITY_DRAG_TYPE } from "@/utils/dragDrop";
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
  actions: { "light.turn_on": { name: "Einschalten", fields: {} } },
} as unknown as EditorCatalog;

const texts = {
  titles: { if: "Wenn / Dann", or: "Oder", wait: "Warten bis", choose: "Auswählen" },
  labels: { if: "Wenn", thenBranch: "Dann", until: "Bis", option: "Option" },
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
  const fire = async (target: DOMWrapper<Element>, type: "dragover" | "drop"): Promise<boolean> => {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.assign(event, { dataTransfer: { types: [PLAIN_ENTITY_DRAG_TYPE], dropEffect: "none" } });
    target.element.dispatchEvent(event);
    await wrapper.vm.$nextTick();
    return event.defaultPrevented;
  };

  return {
    wrapper,
    branch,
    over: (target: DOMWrapper<Element>) => fire(target, "dragover"),
    drop: (target: DOMWrapper<Element>) => fire(target, "drop"),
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

beforeEach(() => setActivePinia(createPinia()));
afterEach(() => {
  drag.end();
  document.body.innerHTML = "";
});

// oxlint-disable-next-line unicorn/no-thenable
const IF = { if: [{ condition: "state", entity_id: "sun.sun", state: "x" }], then: [] };

describe("dropping an entity into a list of another kind (F20)", () => {
  it("takes a sensor as a condition of a Wenn block, although 'Dann' cannot use it", async () => {
    const { wrapper, branch, over, drop, sign, signText, pick, changes } = setup([IF]);
    drag.start(motion);
    await wrapper.vm.$nextTick();

    // The section is not dimmed: something inside takes it, and that is marked
    expect(sign("then").classes()).toContain("flow-view__section--drop-inside");
    expect(signText("then")).toBe(de.flow.drop.sign.inside);
    expect(branch("Wenn").classes()).toContain("flow-block__branch--open");
    expect(branch("Dann").classes()).not.toContain("flow-block__branch--open");

    expect(await over(branch("Dann"))).toBe(false);
    expect(await over(branch("Wenn"))).toBe(true);
    expect(branch("Wenn").classes()).toContain("flow-block__branch--drop");
    // Only the Wenn lights up; "Dann" itself still cannot use a sensor
    expect(sign("then").classes()).not.toContain("flow-view__section--drop-ok");
    expect(signText("then")).toContain("neue Bedingung in „Wenn“");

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
    drag.start(scene);
    await wrapper.vm.$nextTick();

    // A scene is an action, so it fits "Dann", but there is nothing to check about it
    expect(branch("Wenn").classes()).not.toContain("flow-block__branch--open");
    expect(await over(branch("Wenn"))).toBe(false);
    expect(sign("if").classes()).toContain("flow-view__section--drop-no");
  });

  it("dims a section without such a list, as before", async () => {
    const { wrapper, sign, signText } = setup([{ delay: "00:00:05" }]);
    drag.start(motion);
    await wrapper.vm.$nextTick();

    expect(sign("then").classes()).toContain("flow-view__section--drop-no");
    expect(signText("then")).toBe(de.flow.drop.why.sensor);
  });

  it("takes it as a trigger where a wait is for one", async () => {
    const { wrapper, branch, over, drop, pick, changes } = setup([{ wait_for_trigger: [] }]);
    drag.start(motion);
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

  it("puts a light into the actions of an option, a sensor into its conditions", async () => {
    const option = { conditions: [], sequence: [] };
    const first = setup([{ choose: [option] }]);
    drag.start(light);
    await first.wrapper.vm.$nextTick();
    expect(await first.over(first.branch("Option 1"))).toBe(true);
    await first.drop(first.branch("Option 1"));
    expect(first.changes()).toMatchObject([{ listPath: ["actions", 0, "choose", 0, "sequence"] }]);

    const second = setup([{ choose: [option] }]);
    drag.start(motion);
    await second.wrapper.vm.$nextTick();
    expect(await second.over(second.branch("Option 1"))).toBe(true);
    await second.drop(second.branch("Option 1"));
    await second.pick("Bewegung erkannt");
    expect(second.changes()).toMatchObject([
      { listPath: ["actions", 0, "choose", 0, "conditions"], item: { condition: "state" } },
    ]);
  });

  it("shows what is also often used below the obvious triggers, with a heading (F22)", async () => {
    const { wrapper, drop, pick, changes } = setup([]);
    drag.start(motion);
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

  it("asks 'Wohin genau?' only about lists of the section's own kind", async () => {
    const { wrapper, drop } = setup([IF]);
    drag.start(light);
    await wrapper.vm.$nextTick();
    await drop(wrapper.find(".flow-view__section--then > .flow-view__blocks"));

    expect(wrapper.findAll(".choice-list__item").map((item) => item.text())).toEqual([
      expect.stringContaining("Am Ende"),
      expect.stringContaining("Dann"),
    ]);
  });
});
