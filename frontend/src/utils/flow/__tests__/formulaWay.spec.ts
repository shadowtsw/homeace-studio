import { describe, expect, it } from "vitest";

import { valueModesAt } from "@/core/blueprints/form/valueModes";
import type {
  BlockChip,
  CatalogField,
  ChipEdit,
  DisplayBlock,
  EditorCatalog,
  Flow,
} from "@/types/editor";

import { toDisplayFlow, type FlowTexts } from "../toDisplayFlow";

const texts = {
  labels: {},
  titles: {},
  choices: {},
  variants: { fixed: "Fixed value", formula: "Helper or formula" },
  behaviors: {},
  offset: { none: "", before: String, after: String },
  percent: String,
  entity: "entity",
  locale: "en",
} as unknown as FlowTexts;

const FORMULA = "{{ states('input_number.x') | float }}";

const field = (selector: Record<string, unknown>, extra: Partial<CatalogField> = {}) =>
  ({ name: null, required: false, selector, ...extra }) as unknown as CatalogField;

const FIELDS: Record<string, CatalogField> = {
  brightness: field({ number: { min: 0, max: 100 } }),
  message: field({ text: {} }, { required: true }),
  effect: field({ select: { options: ["a", "b"] } }),
  flash: field({ boolean: {} }),
  option: field({ state: {} }),
  volume: field({ number: {} }, { default: 5, required: true }),
  colors: field({ select: { options: ["a", "b"], multiple: true } }),
  transition: field({ duration: {} }),
  at: field({ time: {} }),
  day: field({ date: {} }),
  icon: field({ icon: {} }),
  room: field({ area: {} }),
  thing: field({ entity: {} }),
  extra: field({ object: {} }),
};
const entry = { name: "Do", description: null, fields: FIELDS, target: null };
const catalog = {
  triggers: { "x.do": entry },
  conditions: { "x.do": entry },
  actions: { "x.do": entry, "script.do": entry },
} as unknown as EditorCatalog;

type FlowConfig = Record<string, unknown>;

function shown(config: FlowConfig, missingPaths?: string[]) {
  const flow: Flow = {
    entityId: "automation.a",
    kind: "automation",
    config,
    entityNames: {},
    isEditable: true,
  };
  return toDisplayFlow({ flow, catalog, texts, ...(missingPaths ? { missingPaths } : {}) });
}

/** Every value the blocks can edit, those of their branches as well. */
function editsOf(blocks: DisplayBlock[]): ChipEdit[] {
  return blocks.flatMap((block) => [
    ...[...block.chips, ...block.defaults].flatMap((chip: BlockChip) => chip.edit ?? []),
    ...block.addable,
    ...block.branches.flatMap((branch) => editsOf(branch.blocks)),
  ]);
}

const hasSwitch = (edit: ChipEdit): boolean =>
  edit.variants?.map((variant) => variant.key).join() === "fixed,formula";
const nameOf = (edit: ChipEdit): string => String(edit.path.at(-1));
const SWITCHED = ["brightness", "effect", "flash", "message", "option", "volume"];

describe("the switch „Fester Wert · Helfer oder Formel“ of a value in an action (0.18)", () => {
  const VALUES = {
    brightness: 40,
    message: "hi",
    effect: "a",
    flash: true,
    option: "on",
    volume: 7,
    colors: ["a"],
    transition: "00:00:05",
    at: "07:00:00",
    day: "2026-01-01",
    icon: "mdi:lamp",
    room: "bath",
    thing: "light.a",
    extra: FORMULA,
  };

  it("stands at the set values of one number, text, choice, yes/no or state, and nowhere else", () => {
    const edits = editsOf(shown({ actions: [{ action: "x.do", data: VALUES }] }).actions);

    expect(edits.filter(hasSwitch).map(nameOf).sort()).toEqual(SWITCHED);
    expect(edits.every((edit) => hasSwitch(edit) || edit.variants === undefined)).toBe(true);
  });

  it("stands at a value not set yet: missing, at its default, and under „+ Option“", () => {
    const [block] = shown({ actions: [{ action: "x.do" }] }).actions;
    const names = (edits: ChipEdit[]) => edits.filter(hasSwitch).map(nameOf).sort();
    const chips = (list: BlockChip[] = []) => list.flatMap((chip) => chip.edit ?? []);

    expect(names(chips(block?.chips))).toEqual(["message"]);
    expect(names(chips(block?.defaults))).toEqual(["volume"]);
    expect(names(block?.addable ?? [])).toEqual(["brightness", "effect", "flash", "option"]);
  });

  it("stands at a value an own blueprint waits for", () => {
    const config = { actions: [{ action: "x.do", data: { brightness: null } }] };
    const edits = editsOf(shown(config, ["actions.0.data.brightness"]).actions);
    const asked = edits.find((edit) => edit.isAsked);

    expect(asked && hasSwitch(asked)).toBe(true);
    expect(asked?.variant).toBe("fixed");
  });

  it("opens a formula on its side, with the field of the value beside it", () => {
    const data = { brightness: FORMULA, effect: FORMULA, message: "{% if x %}a{% endif %}" };
    const edits = editsOf(shown({ actions: [{ action: "x.do", data }] }).actions);
    const byName = new Map(edits.map((edit) => [nameOf(edit), edit]));

    for (const name of ["brightness", "effect", "message"]) {
      expect(byName.get(name)).toMatchObject({ variant: "formula", editor: { type: "template" } });
    }
    expect(byName.get("brightness")?.variants?.[0]?.editor).toMatchObject({ type: "number" });
    expect(byName.get("effect")?.variants?.[0]?.editor).toMatchObject({ type: "choice" });
    expect(byName.get("message")?.variants?.[0]?.editor).toMatchObject({ type: "text" });
  });

  it("knows where HA takes only a number, and which field it does not describe", () => {
    const data = { brightness: FORMULA, message: FORMULA, other: FORMULA };
    const flagsOf = (action: string) =>
      editsOf(shown({ actions: [{ action, data }] }).actions)
        .filter((edit) => nameOf(edit) in data)
        .map((edit) => [nameOf(edit), edit.isNumberOnly ?? false, edit.isUndescribed ?? false]);

    expect(flagsOf("x.do")).toEqual([
      ["brightness", true, false],
      ["message", false, false],
      ["other", false, true],
    ]);
    // A script takes whatever it gets
    expect(flagsOf("script.do")[0]).toEqual(["brightness", false, false]);
  });

  it("stays away from triggers and conditions, also inside an action", () => {
    const flow = shown({
      triggers: [{ trigger: "x.do", options: VALUES }],
      conditions: [{ condition: "x.do", options: VALUES }],
      // oxlint-disable-next-line unicorn/no-thenable
      actions: [{ if: [{ condition: "x.do", options: VALUES }], then: [] }],
    });
    const edits = editsOf([...flow.triggers, ...flow.conditions, ...flow.actions]);

    expect(edits.length).toBeGreaterThan(0);
    expect(edits.filter(hasSwitch)).toEqual([]);
    expect(edits.filter((edit) => edit.isSent)).toEqual([]);
  });

  it("stands in the steps of every branch, and only where a formula works", () => {
    const step = { action: "x.do", data: VALUES };
    const config = {
      actions: [
        // oxlint-disable-next-line unicorn/no-thenable
        { if: [], then: [step], else: [step] },
        { choose: [{ conditions: [], sequence: [step] }], default: [step] },
        { repeat: { count: 3, sequence: [step] } },
        { parallel: [step, { sequence: [step] }] },
      ],
    };
    const switched = editsOf(shown(config).actions).filter(hasSwitch);

    expect(switched).toHaveLength(7 * SWITCHED.length + 1);
    for (const { path } of switched) {
      expect([path.join("."), valueModesAt(config, path.join(".")).formula]).toEqual([
        path.join("."),
        true,
      ]);
    }
  });

  it("stands at the number of rounds of „Wiederholen“, not at the other fields made by hand", () => {
    const config = {
      actions: [
        { repeat: { count: 3, sequence: [] } },
        { stop: "done", error: true },
        { wait_template: "{{ true }}", timeout: "00:01:00", continue_on_timeout: false },
      ],
    };

    expect(editsOf(shown(config).actions).filter(hasSwitch).map(nameOf)).toEqual(["count"]);
  });

  it("keeps the field a number of rounds had, so one written as text stays a text", () => {
    const fixedOf = (count: unknown) => {
      const [block] = shown({ actions: [{ repeat: { count, sequence: [] } }] }).actions;
      return editsOf(block ? [block] : []).find(hasSwitch)?.variants?.[0]?.editor.type;
    };

    expect([3, "5", "007", FORMULA].map(fixedOf)).toEqual(["number", "text", "text", "number"]);
  });

  it("only shows a formula for all fields at once", () => {
    const [block] = shown({ actions: [{ action: "x.do", data: "{{ all }}" }] }).actions;

    expect(editsOf(block ? [block] : []).some((edit) => edit.value === "{{ all }}")).toBe(false);
  });
});
