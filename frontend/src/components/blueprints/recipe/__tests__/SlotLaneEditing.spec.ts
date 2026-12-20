// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import { useDragSession } from "@/composables/dragDrop/useDragSession";
import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";
import { useFlowFoldsStore } from "@/stores/flowFoldsStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { EntityOption } from "@/types/editor";

import RecipeView from "../RecipeView.vue";

vi.mock("@/services/editorService", async (original) => {
  const actual = await original<object>();

  return {
    ...actual,
    fetchCatalog: vi.fn<() => Promise<never>>(() => new Promise(() => {})),
    fetchDeviceWords: vi.fn<() => Promise<never>>(() => new Promise(() => {})),
  };
});

// jsdom lays nothing out and scrolls nowhere
window.CSS ??= {} as typeof CSS;
window.CSS.escape ??= (value: string) => value;
Element.prototype.scrollIntoView ??= () => undefined;

/**
 * Editing the steps of a place like a flow (review of 16.12., findings 8, 9 and 10): the lane's
 * blocks carry the place's key in their id on the page (`slot:<key>:actions.0`), while moving,
 * describing, folding and the line under an event trigger work with their place in the steps.
 */

const FLOW_ID = "fill:automation:homeace/door.yaml";

const after = {
  key: "after",
  name: "Danach",
  description: "",
  selector: { kind: "action", options: {} },
  field: "slot",
  role: "optional",
  section: null,
  default: [],
} as unknown as Ingredient;

const startedBy = {
  key: "started_by",
  name: "Auch ausgelöst von",
  description: "",
  selector: { kind: "trigger", options: {} },
  field: "slot",
  role: "optional",
  section: null,
  default: [],
} as unknown as Ingredient;

const recipe = {
  domain: "automation",
  ingredients: [startedBy, after],
  sections: [],
  flow: {
    triggers: [
      { trigger: "state", entity_id: "binary_sensor.door", to: "on" },
      { "!input": "started_by" },
    ],
    actions: [
      { action: "light.turn_on", target: { entity_id: "light.hall" } },
      { "!input": "after" },
    ],
  },
} as unknown as Recipe;

const stepA = { event: "step_a" };
const stepB = { event: "step_b" };
const stepC = { event: "step_c" };
const ifThen = {
  if: [{ condition: "state", entity_id: "sun.sun", state: "below_horizon" }],
  // oxlint-disable-next-line unicorn/no-thenable
  then: [{ event: "step_dark" }],
};

const dimmer = {
  entityId: "event.dimmer_action",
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

const session = useDragSession();

/** A pointer event as the browser sends it; jsdom has no PointerEvent. */
function pointer(type: string, x: number, y: number): PointerEvent {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: x,
    clientY: y,
    button: 0,
    buttons: type === "pointerup" ? 0 : 1,
  });
  Object.assign(event, { pointerType: "mouse", pointerId: 1 });
  return event as PointerEvent;
}

function setup(values: Record<string, unknown>) {
  return mount(RecipeView, {
    props: { recipe, flowId: FLOW_ID, isTechnicalDetailsVisible: false, values, isFilling: true },
    attachTo: document.body,
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
}

/** The lane's blocks stacked 40 px apart, 30 px high: jsdom has no layout of its own. */
function layOut(blocks: HTMLElement[]): void {
  blocks.forEach((block, index) => {
    const top = index * 40;
    block.getBoundingClientRect = () =>
      ({ top, bottom: top + 30, height: 30, left: 0, right: 200, width: 200 }) as DOMRect;
  });
}

/** Picks an entry of the open menu by its text. */
function pick(text: string): void {
  [...document.body.querySelectorAll<HTMLElement>("button, [role='option']")]
    .find((item) => item.textContent?.includes(text))
    ?.click();
}

describe("editing the steps of a place like a flow (review 16.12.)", () => {
  beforeEach(() => setActivePinia(createPinia()));
  afterEach(() => {
    session.cancel();
    document.body.innerHTML = "";
  });

  it("puts a dragged step between the two it is dropped between, not at the end (finding 8)", async () => {
    const wrapper = setup({ after: [stepA, stepB, stepC] });
    await flushPromises();

    const lane = wrapper.get("[data-slot-lane='after']").element as HTMLElement;
    const blocks = [
      ...lane.querySelectorAll<HTMLElement>("[data-block-id^='slot:after:actions.']"),
    ];
    expect(blocks.map((block) => block.dataset.blockId)).toEqual([
      "slot:after:actions.0",
      "slot:after:actions.1",
      "slot:after:actions.2",
    ]);
    layOut(blocks);

    // A grabbed at its head, let go between B (middle at 55) and C (middle at 95)
    blocks[0]!.querySelector(".flow-block__head")!.dispatchEvent(pointer("pointerdown", 10, 10));
    window.dispatchEvent(pointer("pointermove", 30, 10));
    await flushPromises();
    const list = lane.querySelector<HTMLElement>("[data-drop-key]")!;
    expect(session.overElement(list, 10, 70)?.isOk).toBe(true);
    session.release();
    await flushPromises();

    expect(wrapper.emitted("set-value")).toEqual([["after", [stepB, stepA, stepC]]]);
  });

  it("keeps a description typed for a step of the place (finding 9)", async () => {
    const wrapper = setup({ after: [stepA, stepB] });
    await flushPromises();

    await wrapper.get("[data-slot-lane='after'] .flow-block__menu").trigger("click");
    await flushPromises();
    pick("Beschreibung");
    await flushPromises();
    const input = wrapper.get("[data-slot-lane='after'] input[data-describe-input]");
    await input.setValue("Abends");
    await input.trigger("keydown", { key: "Enter" });
    await flushPromises();

    expect(wrapper.emitted("set-value")).toEqual([
      ["after", [{ ...stepA, alias: "Abends" }, stepB]],
    ]);
  });

  it("keeps a folded step of the place by its place in the steps (finding 10)", async () => {
    const wrapper = setup({ after: [ifThen] });
    await flushPromises();

    await wrapper.get("[data-slot-lane='after'] [data-fold-toggle]").trigger("click");
    await flushPromises();

    expect([...useFlowFoldsStore().foldedOf(`${FLOW_ID}#after`)]).toEqual(["actions.0"]);
    expect(wrapper.find("[data-slot-lane='after'] .flow-block--folded").exists()).toBe(true);

    // Opened again later: still folded
    wrapper.unmount();
    const again = setup({ after: [ifThen] });
    await flushPromises();
    expect(again.find("[data-slot-lane='after'] .flow-block--folded").exists()).toBe(true);
  });

  it("says under an event trigger of the place that it comes for every value (finding 10)", async () => {
    useLookupsStore().entities = [dimmer];
    const trigger = {
      trigger: "event.received",
      target: { entity_id: dimmer.entityId },
      options: { event_type: ["press_release"] },
    };
    const wrapper = setup({ started_by: [trigger] });
    await flushPromises();

    const line = wrapper.get("[data-slot-lane='started_by'] [data-event-check]");
    expect(line.text()).toContain("Gilt für jedes „button“");
  });
});
