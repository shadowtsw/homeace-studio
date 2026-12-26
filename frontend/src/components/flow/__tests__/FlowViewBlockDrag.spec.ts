// @vitest-environment jsdom
import { mount, type DOMWrapper } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import { DRAG_KIND, useDragSession } from "@/composables/dragDrop/useDragSession";
import de from "@/locales/de";
import type { EditorCatalog, Flow } from "@/types/editor";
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
Element.prototype.scrollIntoView ??= () => undefined;

const catalog = { triggers: {}, conditions: {}, actions: {} } as unknown as EditorCatalog;

const texts = {
  titles: { if: "Wenn / Dann", delay: "Warten", state_condition: "Zustand ist" },
  labels: {
    if: "Wenn",
    thenBranch: "Dann",
    elseBranch: "Sonst",
    state: "ist",
    option: "Option",
    optionConditions: "Bedingungen",
    optionActions: "Aktionen",
  },
  choices: {},
  entity: "Entität",
} as unknown as FlowTexts;

/** A Wenn / Dann of HA: its condition and its steps. */
const ifThen = (state: string, steps: unknown[]): Record<string, unknown> => ({
  if: [{ condition: "state", entity_id: "sun.sun", state }],
  // oxlint-disable-next-line unicorn/no-thenable
  then: steps,
});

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

function setup(actions: unknown[], entityId = "automation.test") {
  const flow: Flow = {
    entityId,
    kind: "automation",
    config: { triggers: [], conditions: [], actions },
    entityNames: {},
    isEditable: true,
  };
  const wrapper = mount(FlowView, {
    props: {
      entityId,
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
  const block = (id: string): DOMWrapper<Element> => wrapper.find(`[data-block-id="${id}"]`);

  return {
    wrapper,
    block,
    /** The branch of a block by its label ("Wenn", "Dann"). */
    branch: (id: string, label: string): DOMWrapper<Element> =>
      block(id)
        .findAll(":scope > .flow-block__branch")
        .find((item) => item.find(".flow-block__branch-label").text() === label)!,
    section: (key: "when" | "if" | "then") => wrapper.find(`.flow-view__section--${key}`),
    /** Grabs the block at its head and moves the pointer past 10 px. */
    grab: async (id: string): Promise<void> => {
      block(id)
        .find(".flow-block__head")
        .element.dispatchEvent(pointer("pointerdown", 10, 10));
      window.dispatchEvent(pointer("pointermove", 30, 10));
      await wrapper.vm.$nextTick();
    },
    /** The pointer over the element (at the end of its list in jsdom). */
    over: async (target: DOMWrapper<Element>): Promise<boolean> => {
      const status = session.overElement(target.element, 0, 0);
      await wrapper.vm.$nextTick();
      return status?.isOk === true;
    },
    release: async (): Promise<void> => {
      session.release();
      await wrapper.vm.$nextTick();
    },
    changes: () => wrapper.emitted("change")?.map(([change]) => change) ?? [],
  };
}

beforeEach(() => setActivePinia(createPinia()));
afterEach(() => {
  session.cancel();
  document.body.innerHTML = "";
});

const SWITCH = [ifThen("a", [{ delay: 1 }]), ifThen("b", [{ delay: 2 }])];

describe("dragging a block of the flow (0.17.0, Fund 14)", () => {
  it("moves a step into the Dann of another Wenn / Dann, and the lists light up", async () => {
    const { grab, over, release, branch, section, block, changes } = setup(SWITCH);
    await grab("actions.0.then.0");

    expect(session.active.value).toMatchObject({ kind: DRAG_KIND.block, id: "actions.0.then.0" });
    expect(block("actions.0.then.0").classes()).toContain("flow-block--lifted");
    // Actions fit "Dann", not "Wenn" or "Und nur wenn"
    expect(section("then").classes()).toContain("flow-view__section--drop-ok");
    expect(section("when").classes()).toContain("flow-view__section--drop-no");
    expect(section("if").classes()).toContain("flow-view__section--drop-no");

    expect(await over(branch("actions.1", "Dann"))).toBe(true);
    expect(session.status.value?.text).toContain("verschieben nach „Dann“");
    expect(branch("actions.1", "Dann").classes()).toContain("flow-block__branch--drop");

    await release();
    expect(changes()).toEqual([
      {
        type: "moveTo",
        from: { listPath: ["actions", 0, "then"], index: 0 },
        to: { listPath: ["actions", 1, "then"], index: 1 },
      },
    ]);
  });

  it("says in grey why a list of another kind does not take it", async () => {
    const { grab, over, branch, release, changes } = setup(SWITCH);
    await grab("actions.0.then.0");

    expect(await over(branch("actions.1", "Wenn"))).toBe(false);
    expect(session.status.value?.text).toBe(de.flow.move.why.actionCondition);

    await release();
    expect(changes()).toEqual([]);
  });

  it("never puts a Wenn / Dann into its own branch", async () => {
    const { grab, over, branch } = setup(SWITCH);
    await grab("actions.0");

    expect(await over(branch("actions.0", "Dann"))).toBe(false);
    expect(session.status.value?.text).toBe(de.flow.move.why.self);
    // The other one's branch takes it
    expect(await over(branch("actions.1", "Dann"))).toBe(true);
  });

  it("says where it lies already, and Escape puts everything back", async () => {
    const { grab, over, branch, block, changes, wrapper } = setup(SWITCH);
    await grab("actions.0.then.0");

    expect(await over(branch("actions.0", "Dann"))).toBe(false);
    expect(session.status.value?.text).toBe(de.flow.move.why.same);

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await wrapper.vm.$nextTick();
    expect(session.active.value).toBeNull();
    expect(block("actions.0.then.0").classes()).not.toContain("flow-block--lifted");
    expect(changes()).toEqual([]);
  });

  it("keeps a block in its own flow: another flow refuses it by name", async () => {
    const first = setup(SWITCH);
    const second = setup(SWITCH, "automation.other");
    await first.grab("actions.0.then.0");

    expect(await second.over(second.branch("actions.1", "Dann"))).toBe(false);
    expect(session.status.value?.text).toBe(de.drag.why.blockOnlyFlow);
    expect(second.section("then").classes()).not.toContain("flow-view__section--drop-ok");
  });
});

describe("the sign of the section under the pointer says what the card says (0.17.3)", () => {
  /** The sign at the head of "Dann": words and colour, or null when there is none. */
  const signOfThen = (wrapper: ReturnType<typeof setup>["wrapper"]) => {
    const sign = wrapper.find(".flow-view__section--then .flow-view__drop-sign");
    return sign.exists()
      ? { text: sign.text(), isOk: !sign.classes().includes("flow-view__drop-sign--no") }
      : null;
  };

  it("shows no sign at the start of the drag, only under the pointer", async () => {
    const { wrapper, grab } = setup(SWITCH);
    await grab("actions.0.then.0");

    expect(signOfThen(wrapper)).toBeNull();
  });

  it("is grey and says the same over the block's own place (every drag begins there)", async () => {
    const { wrapper, grab, over, block } = setup(SWITCH);
    await grab("actions.0.then.0");
    await over(block("actions.0.then.0"));

    expect(session.status.value?.text).toBe(de.flow.move.why.same);
    expect(signOfThen(wrapper)).toEqual({ text: de.flow.move.why.same, isOk: false });
  });

  it("is grey with the reason over a list of another kind", async () => {
    const { wrapper, grab, over, branch } = setup(SWITCH);
    await grab("actions.0.then.0");
    await over(branch("actions.1", "Wenn"));

    expect(signOfThen(wrapper)).toEqual({ text: de.flow.move.why.actionCondition, isOk: false });
  });

  it("is coloured with the card's words over a list that takes the block", async () => {
    const { wrapper, grab, over, branch } = setup(SWITCH);
    await grab("actions.0.then.0");
    await over(branch("actions.1", "Dann"));

    const text = session.status.value?.text ?? "";
    expect(text).toContain("verschieben nach „Dann“");
    expect(signOfThen(wrapper)).toEqual({ text, isOk: true });
  });

  it("goes away again when the pointer leaves", async () => {
    const { wrapper, grab, over, branch } = setup(SWITCH);
    await grab("actions.0.then.0");
    await over(branch("actions.1", "Dann"));
    session.overElement(document.body, 0, 0);
    await wrapper.vm.$nextTick();

    expect(signOfThen(wrapper)).toBeNull();
  });
});

describe("„Verschieben nach …“ in the block menu (F1)", () => {
  it("lists the lists of the block's kind, its own grey, and moves it to the end", async () => {
    const { wrapper, block, changes } = setup(SWITCH);
    await block("actions.0.then.0").find(".flow-block__menu").trigger("click");
    const lines = () => wrapper.findAll(".choice-list__item");
    await lines()
      .find((item) => item.text() === de.flow.block.moveTo)!
      .trigger("click");

    const texts = lines().map((item) => item.text());
    expect(texts[0]).toContain(de.flow.move.section);
    // Its own list is grey with the reason
    const own = lines().find((item) => item.text().includes(de.flow.move.here))!;
    expect(own.attributes("disabled")).toBeDefined();
    // No condition lists
    expect(texts.some((text) => text.startsWith("Wenn"))).toBe(false);

    const other = lines().find(
      (item) =>
        item.text().startsWith("Zweig „Dann“") &&
        !item.text().includes(de.flow.move.here) &&
        !item.text().includes(de.flow.move.section),
    )!;
    await other.trigger("click");
    expect(changes()).toEqual([
      {
        type: "moveTo",
        from: { listPath: ["actions", 0, "then"], index: 0 },
        to: { listPath: ["actions", 1, "then"], index: 1 },
      },
    ]);
  });
});

describe("dragging a block into an option of Auswählen (0.17.0, Fund 40)", () => {
  const FLOW = [ifThen("a", [{ delay: 1 }]), { choose: [{ conditions: [], sequence: [] }] }];
  /** One of the two lists of the option: its conditions or its actions. */
  const list = (wrapper: ReturnType<typeof setup>["wrapper"], section: string) =>
    wrapper.find(`[data-block-id="actions.1"] .flow-branches__list[data-branch-list="${section}"]`);

  it("puts a condition into the option's conditions, never into its actions", async () => {
    const { wrapper, grab, over, release, changes } = setup(FLOW);
    await grab("actions.0.if.0");

    expect(await over(list(wrapper, "action"))).toBe(false);
    expect(await over(list(wrapper, "condition"))).toBe(true);
    expect(session.status.value?.text).toContain("verschieben nach „Option 1 · Bedingungen“");
    expect(list(wrapper, "condition").classes()).toContain("flow-block__branch--drop");

    await release();
    expect(changes()).toEqual([
      {
        type: "moveTo",
        from: { listPath: ["actions", 0, "if"], index: 0 },
        to: { listPath: ["actions", 1, "choose", 0, "conditions"], index: 0 },
      },
    ]);
  });

  it("puts a step into the option's actions, never into its conditions", async () => {
    const { wrapper, grab, over, release, changes } = setup(FLOW);
    await grab("actions.0.then.0");

    expect(await over(list(wrapper, "condition"))).toBe(false);
    expect(await over(list(wrapper, "action"))).toBe(true);
    expect(session.status.value?.text).toContain("verschieben nach „Option 1 · Aktionen“");

    await release();
    expect(changes()).toEqual([
      {
        type: "moveTo",
        from: { listPath: ["actions", 0, "then"], index: 0 },
        to: { listPath: ["actions", 1, "choose", 0, "sequence"], index: 0 },
      },
    ]);
  });
});
