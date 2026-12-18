// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import type { DisplayBlock, EditorCatalog, Flow } from "@/types/editor";
import { emptyListNotesIn } from "@/utils/flow/branchNotes";
import { toDisplayFlow, type FlowTexts } from "@/utils/flow/toDisplayFlow";

import FlowView from "../FlowView.vue";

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
const OFF = { ...SUN, enabled: false };
const option = (conditions: unknown[], sequence: unknown[] = []) => ({ conditions, sequence });
const group = (condition: string, conditions: unknown[]) => ({
  if: [{ condition, conditions }],
  // oxlint-disable-next-line unicorn/no-thenable
  then: [],
});

function displayOf(actions: unknown[]) {
  const flow: Flow = {
    entityId: "automation.test",
    kind: "automation",
    config: { triggers: [], conditions: [], actions },
    entityNames: {},
    isEditable: true,
  };
  return { flow, display: toDisplayFlow({ flow, catalog, texts }) };
}

function mountFlow(actions: unknown[]) {
  const { flow, display } = displayOf(actions);
  return mount(FlowView, {
    props: {
      entityId: flow.entityId,
      flow: display,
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
}

const notesOf = (actions: unknown[]) =>
  mountFlow(actions)
    .findAll("[data-branch-always]")
    .map((note) => note.text());

const said = (key: keyof typeof de.flow.branch, lead: keyof typeof de.flow.branch): string =>
  de.flow.branch[key].replace("{lead}", de.flow.branch[lead]);

beforeEach(() => setActivePinia(createPinia()));
afterEach(() => {
  document.body.innerHTML = "";
});

describe("only disabled conditions count as none (counter-review G3, G4)", () => {
  it("warns at „Wiederholen solange“ with only disabled conditions, with „aktive“", () => {
    expect(notesOf([{ repeat: { while: [OFF, { ...OFF }], sequence: [] } }])).toEqual([
      said("alwaysWhile", "leadNoActiveCondition"),
    ]);
    expect(de.flow.branch.leadNoActiveCondition).toBe("Keine aktive Bedingung");
  });

  it("says nothing when one condition is switched on", () => {
    expect(notesOf([{ repeat: { while: [OFF, SUN], sequence: [] } }])).toEqual([]);
  });

  it("warns at an option, a Wenn and the groups", () => {
    expect(notesOf([{ choose: [option([OFF])] }])).toEqual([
      said("alwaysOption", "leadNoActiveCondition"),
    ]);
    // oxlint-disable-next-line unicorn/no-thenable
    expect(notesOf([{ if: [OFF], then: [] }])).toEqual([said("alwaysIf", "leadNoActiveCondition")]);
    expect(notesOf([group("or", [OFF])])).toEqual([said("emptyGroupNever", "leadNothingActive")]);
    expect(notesOf([group("and", [OFF])])).toEqual([said("emptyGroupMet", "leadNothingActive")]);
    expect(notesOf([group("not", [OFF])])).toEqual([said("emptyGroupMet", "leadNothingActive")]);
  });

  it("says nothing under a block that is itself disabled, or below one that is", () => {
    expect(notesOf([{ enabled: false, repeat: { while: [], sequence: [] } }])).toEqual([]);
    expect(notesOf([{ enabled: false, repeat: { while: [OFF], sequence: [] } }])).toEqual([]);
    expect(
      notesOf([
        {
          enabled: false,
          if: [SUN],
          // oxlint-disable-next-line unicorn/no-thenable
          then: [{ repeat: { while: [], sequence: [] } }],
        },
      ]),
    ).toEqual([]);
  });

  it("shortens the text of the empty „Eines davon“ to what is always true (G4)", () => {
    expect(notesOf([group("or", [])])).toEqual(["Leer: so nie erfüllt."]);
  });
});

describe("the folded head with only disabled conditions (counter-review G3)", () => {
  const blockOf = (action: unknown): DisplayBlock => {
    const found = displayOf([action]).display.actions[0];
    if (!found) throw new Error("no block");
    return found;
  };

  it("keeps the mark for a loop with only disabled conditions, not for a switched-on one", () => {
    expect(emptyListNotesIn(blockOf({ repeat: { while: [OFF], sequence: [] } }))).toEqual([
      { key: "alwaysWhile", isBlocking: true, isActiveOnly: true },
    ]);
    expect(emptyListNotesIn(blockOf({ repeat: { while: [OFF, SUN], sequence: [] } }))).toEqual([]);
  });

  it("says nothing of a loop inside a disabled block", () => {
    const inner = { repeat: { while: [], sequence: [] } };
    // oxlint-disable-next-line unicorn/no-thenable
    expect(emptyListNotesIn(blockOf({ enabled: false, if: [SUN], then: [inner] }))).toEqual([]);
    // oxlint-disable-next-line unicorn/no-thenable
    expect(emptyListNotesIn(blockOf({ if: [SUN], then: [{ ...inner, enabled: false }] }))).toEqual(
      [],
    );
    // oxlint-disable-next-line unicorn/no-thenable
    expect(emptyListNotesIn(blockOf({ if: [SUN], then: [inner] }))).toHaveLength(1);
  });

  it("says nothing of a loop folded under a block that is disabled (Session 108, finding 10)", async () => {
    const inner = { repeat: { while: [], sequence: [] } };
    const around = (extra: object) => [
      // oxlint-disable-next-line unicorn/no-thenable
      { ...extra, if: [SUN], then: [{ if: [SUN], then: [inner] }, inner] },
    ];
    const marksOf = async (extra: object) => {
      localStorage.clear();
      setActivePinia(createPinia());
      const wrapper = mountFlow(around(extra));
      for (const id of ["actions.0.then.0", "actions.0.then.1"])
        await wrapper.get(`[data-block-id="${id}"] [data-fold-toggle]`).trigger("click");
      return wrapper.findAll("[data-fold-note]").map((mark) => mark.text());
    };

    expect(await marksOf({})).toEqual([de.flow.fold.alwaysWhile, de.flow.fold.alwaysWhile]);
    expect(await marksOf({ enabled: false })).toEqual([]);
  });
});
