// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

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
  titles: { if: "Wenn / Dann", choose: "Auswählen", delay: "Warten" },
  labels: {
    if: "Wenn",
    thenBranch: "Dann",
    else: "Sonst",
    option: "Option",
    optionConditions: "Bedingungen",
    optionActions: "Aktionen",
    default: "Sonst",
  },
  choices: {},
  entity: "Entität",
} as unknown as FlowTexts;

const SUN = { condition: "state", entity_id: "sun.sun", state: "below_horizon" };
const option = (conditions: unknown[], sequence: unknown[] = []) => ({ conditions, sequence });

function setup(actions: unknown[], { isEditable = true } = {}) {
  const flow: Flow = {
    entityId: "automation.test",
    kind: "automation",
    config: { triggers: [], conditions: [], actions },
    entityNames: {},
    isEditable,
  };
  const wrapper = mount(FlowView, {
    props: {
      entityId: flow.entityId,
      flow: toDisplayFlow({ flow, catalog, texts }),
      kind: "automation",
      isLoading: false,
      hasError: false,
      isEditable,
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
  const block = wrapper.find('[data-block-id="actions.0"]');
  /** The ⋮ at the head of a branch by its label ("Option 1", "Sonst"). */
  const menuOf = (label: string) =>
    block
      .findAll(":scope > .flow-block__branch")
      .find((branch) => branch.find(".flow-block__branch-label").text() === label)
      ?.find("[data-branch-menu]");
  const lines = () => wrapper.findAll(".choice-list__item");

  return {
    wrapper,
    block,
    menuOf,
    lines,
    /** The menu line whose first words read so. */
    line: (label: string) => lines().find((item) => item.find("span > span").text() === label),
    adds: () => block.findAll("[data-branch-add]").map((button) => button.text()),
    changes: () => wrapper.emitted("change")?.map(([change]) => change) ?? [],
  };
}

/** A hint as the app says it: its text with the words that open it. */
const said = (key: keyof typeof de.flow.branch, lead = "leadNoCondition"): string =>
  de.flow.branch[key].replace("{lead}", de.flow.branch[lead as keyof typeof de.flow.branch]);

beforeEach(() => setActivePinia(createPinia()));
afterEach(() => {
  document.body.innerHTML = "";
});

describe("options and „Sonst“ of Auswählen (0.17.0, Fund 39)", () => {
  it("adds one more option with nothing in it, and „Sonst“ as an empty list", async () => {
    const { block, adds, changes } = setup([{ choose: [option([SUN])] }]);
    expect(adds()).toEqual(["Option 2", de.flow.branch.addFallback]);

    await block.find('[data-branch-add="option"]').trigger("click");
    await block.find('[data-branch-add="fallback"]').trigger("click");
    expect(changes()).toEqual([
      {
        type: "insert",
        listPath: ["actions", 0, "choose"],
        item: { conditions: [], sequence: [] },
      },
      { type: "set", path: ["actions", 0, "default"], value: [] },
    ]);
  });

  it("puts „+ Option N“ before „Sonst“ and offers no second „Sonst“", () => {
    const { block, adds } = setup([{ choose: [option([SUN])], default: [] }]);
    expect(adds()).toEqual(["Option 2"]);

    const order = [...block.element.children]
      .filter((child) => child.matches(".flow-block__branch, .flow-branches__adds"))
      .map((child) => child.querySelector(".flow-block__branch-label")?.textContent?.trim() ?? "+");
    expect(order).toEqual(["Option 1", "+", "Sonst"]);
  });

  it("shows an option's conditions and actions apart, each with a heading", () => {
    const { block } = setup([{ choose: [option([SUN], [{ delay: 1 }])] }]);
    const lists = block.findAll(".flow-branches__list");

    expect(lists.map((list) => list.attributes("data-drop-key"))).toEqual([
      "condition:actions.0.choose.0.conditions",
      "action:actions.0.choose.0.sequence",
    ]);
    expect(lists.map((list) => list.find(".flow-branch-list__label").text())).toEqual([
      "Bedingungen",
      "Aktionen",
    ]);
    expect(lists[0]?.find('[data-block-id="actions.0.choose.0.conditions.0"]').exists()).toBe(true);
    expect(lists[1]?.find('[data-block-id="actions.0.choose.0.sequence.0"]').exists()).toBe(true);
  });

  it("moves, copies and removes an option through its ⋮, saying what goes with it", async () => {
    const { menuOf, lines, line, changes } = setup([
      { choose: [option([SUN], [{ delay: 1 }]), option([SUN])] },
    ]);
    await menuOf("Option 1")?.trigger("click");

    expect(lines().map((item) => item.find("span > span").text())).toEqual([
      de.flow.block.down,
      de.flow.block.duplicate,
      de.flow.block.remove,
    ]);
    // Like "Löschen" of a block: no question, the line says beforehand what goes with it
    expect(line(de.flow.block.remove)?.text()).toContain("Mit 2 Bausteinen darin.");
    expect(line(de.flow.block.remove)?.attributes("disabled")).toBeUndefined();
    await line(de.flow.block.remove)?.trigger("click");
    expect(changes()).toEqual([
      { type: "remove", listPath: ["actions", 0, "choose"], index: 0, name: "Option 1" },
    ]);
  });

  it("moves the second option up and copies it", async () => {
    const { menuOf, lines, line, changes } = setup([{ choose: [option([SUN]), option([])] }]);
    await menuOf("Option 2")?.trigger("click");
    expect(lines().map((item) => item.find("span > span").text())).toEqual([
      de.flow.block.up,
      de.flow.block.duplicate,
      de.flow.block.remove,
    ]);
    // An empty option says nothing more under "Löschen"
    expect(line(de.flow.block.remove)?.find("small").exists()).toBe(false);
    await line(de.flow.block.up)?.trigger("click");

    await menuOf("Option 2")?.trigger("click");
    await line(de.flow.block.duplicate)?.trigger("click");
    expect(changes()).toEqual([
      { type: "move", listPath: ["actions", 0, "choose"], from: 1, to: 0 },
      { type: "duplicate", listPath: ["actions", 0, "choose"], index: 1 },
    ]);
  });

  it("keeps the last option: „Löschen“ is grey and says why", async () => {
    const { menuOf, lines, line, changes } = setup([{ choose: [option([SUN])] }]);
    await menuOf("Option 1")?.trigger("click");

    expect(lines().map((item) => item.find("span > span").text())).toEqual([
      de.flow.block.duplicate,
      de.flow.block.remove,
    ]);
    const remove = line(de.flow.block.remove);
    expect(remove?.attributes("disabled")).toBeDefined();
    expect(remove?.find("small").text()).toBe(de.flow.branch.removeLast);
    await remove?.trigger("click");
    expect(changes()).toEqual([]);
  });

  it("removes „Sonst“ through its ⋮; then „+ Sonst“ is back on offer", async () => {
    const { menuOf, lines, line, changes } = setup([
      { choose: [option([SUN])], default: [{ delay: 1 }] },
    ]);
    await menuOf("Sonst")?.trigger("click");

    expect(lines().map((item) => item.find("span > span").text())).toEqual([de.flow.block.remove]);
    expect(line(de.flow.block.remove)?.text()).toContain("Mit 1 Baustein darin.");
    await line(de.flow.block.remove)?.trigger("click");
    expect(changes()).toEqual([
      {
        type: "set",
        path: ["actions", 0, "default"],
        value: undefined,
        isBranch: true,
        name: "Sonst",
      },
    ]);

    // The flow without it (what the page hands back after the change) offers it again
    const again = setup([{ choose: [option([SUN])] }]);
    expect(again.adds()).toEqual(["Option 2", de.flow.branch.addFallback]);
  });
});

describe("„Sonst“ of Wenn / Dann (0.17.0, Fund 39)", () => {
  const IF = (extra: Record<string, unknown> = {}) => ({
    if: [SUN],
    // oxlint-disable-next-line unicorn/no-thenable
    then: [{ delay: 1 }],
    ...extra,
  });

  it("adds „Sonst“ as an empty list, offered once", async () => {
    const { block, adds, changes } = setup([IF()]);
    expect(adds()).toEqual([de.flow.branch.addFallback]);
    await block.find('[data-branch-add="fallback"]').trigger("click");
    expect(changes()).toEqual([{ type: "set", path: ["actions", 0, "else"], value: [] }]);

    expect(setup([IF({ else: [] })]).adds()).toEqual([]);
  });

  it("removes „Sonst“ through its ⋮; Wenn and Dann have none", async () => {
    const { menuOf, line, changes } = setup([IF({ else: [] })]);
    expect(menuOf("Wenn")?.exists() ?? false).toBe(false);
    expect(menuOf("Dann")?.exists() ?? false).toBe(false);

    await menuOf("Sonst")?.trigger("click");
    await line(de.flow.block.remove)?.trigger("click");
    expect(changes()).toEqual([
      {
        type: "set",
        path: ["actions", 0, "else"],
        value: undefined,
        isBranch: true,
        name: "Sonst",
      },
    ]);
  });
});

describe("no condition: HA takes it as met (0.17.0, Session 94)", () => {
  const notes = (wrapper: ReturnType<typeof setup>["wrapper"]) =>
    wrapper.findAll("[data-branch-always]").map((note) => ({
      text: note.text(),
      isWarning: note.classes().includes("flow-block__hint--never"),
    }));

  it("says that an option without one is always taken, in warning colour when it blocks", () => {
    const { wrapper } = setup([{ choose: [option([]), option([SUN])] }]);
    expect(notes(wrapper)).toEqual([{ text: said("alwaysOptionBlocks"), isWarning: true }]);

    const last = setup([{ choose: [option([SUN]), option([])] }]);
    expect(notes(last.wrapper)).toEqual([{ text: said("alwaysOption"), isWarning: false }]);

    const withFallback = setup([{ choose: [option([SUN]), option([])], default: [] }]);
    expect(notes(withFallback.wrapper)).toEqual([
      { text: said("alwaysOptionBlocks"), isWarning: true },
    ]);
  });

  it("says that a Wenn without one always runs „Dann“", () => {
    // oxlint-disable-next-line unicorn/no-thenable
    const { wrapper } = setup([{ if: [], then: [] }]);
    expect(notes(wrapper)).toEqual([{ text: said("alwaysIf"), isWarning: false }]);

    // oxlint-disable-next-line unicorn/no-thenable
    const withElse = setup([{ if: [], then: [], else: [] }]);
    expect(notes(withElse.wrapper)).toEqual([{ text: said("alwaysIfElse"), isWarning: true }]);
  });
});

describe("empty loops and groups (Session 101, review F2 and F6)", () => {
  const notes = (wrapper: ReturnType<typeof setup>["wrapper"]) =>
    wrapper.findAll("[data-branch-always]").map((note) => ({
      text: note.text(),
      isWarning: note.classes().includes("flow-block__hint--never"),
    }));
  const group = (condition: string, conditions: unknown[] = []) => ({
    if: [{ condition, conditions }],
    // oxlint-disable-next-line unicorn/no-thenable
    then: [],
  });

  it("warns that „Wiederholen solange“ without a condition repeats up to 10.000 times", () => {
    const { wrapper } = setup([{ repeat: { while: [], sequence: [] } }]);
    expect(notes(wrapper)).toEqual([{ text: said("alwaysWhile"), isWarning: true }]);
    // Owner 22.12. (Session 144 Punkt 8): HA ends the whole run, the same sentence as on the tile
    expect(said("alwaysWhile")).toBe(
      "Keine Bedingung: Home Assistant wiederholt 10.000-mal und bricht den Durchlauf dann ab.",
    );
  });

  it("says nothing for „Wiederholen bis“ without a condition, which runs once", () => {
    const { wrapper } = setup([{ repeat: { until: [], sequence: [] } }]);
    expect(notes(wrapper)).toEqual([]);
  });

  it("says nothing for a „solange“ that has a condition", () => {
    const { wrapper } = setup([{ repeat: { while: [SUN], sequence: [] } }]);
    expect(notes(wrapper)).toEqual([]);
  });

  it("warns that an empty „Eines davon“ is never met", () => {
    const { wrapper } = setup([group("or")]);
    expect(notes(wrapper)).toEqual([
      { text: said("emptyGroupNever", "leadEmpty"), isWarning: true },
    ]);
  });

  it("notes, without a warning, that an empty „Alle davon“ and „Keines davon“ count as met", () => {
    for (const kind of ["and", "not"]) {
      const { wrapper } = setup([group(kind)]);
      expect(notes(wrapper)).toEqual([
        { text: said("emptyGroupMet", "leadEmpty"), isWarning: false },
      ]);
    }
  });

  it("says nothing for a group with a condition in it", () => {
    const { wrapper } = setup([group("or", [SUN])]);
    expect(notes(wrapper)).toEqual([]);
  });
});

describe("a flow that cannot be edited here", () => {
  it("has no „+ Option“, „+ Sonst“ or ⋮ at a branch", () => {
    const { block, adds, menuOf } = setup([{ choose: [option([SUN])] }], { isEditable: false });
    expect(adds()).toEqual([]);
    expect(menuOf("Option 1")?.exists() ?? false).toBe(false);
    expect(block.find(".flow-branches__adds").exists()).toBe(false);
  });
});
