import { describe, expect, it } from "vitest";

import type { BlockChip, DisplayBlock, DisplayFlow } from "@/types/editor";
import { knownEntitiesOf } from "@/utils/templates/formulaPatterns";

import { hasFormula, markFormulaChips } from "../markFormulaChips";

const formulaChip = (value: string): BlockChip => ({
  kind: "value",
  label: "Temperatur",
  text: value,
  edit: {
    path: ["actions", 0],
    title: "Temperatur",
    editor: { type: "template" },
    value,
    isRemovable: true,
  },
});

const block = (chips: BlockChip[], inner: DisplayBlock[] = []): DisplayBlock => ({
  id: "actions.0",
  section: "action",
  icon: "",
  title: "",
  chips,
  defaults: [],
  branches: inner.length > 0 ? [{ label: "dann", blocks: inner, add: [] }] : [],
  position: { listPath: ["actions"], index: 0, count: 1 },
  isDisabled: false,
  addable: [],
  isUnknown: false,
  raw: {},
});

const flowOf = (blocks: DisplayBlock[]): DisplayFlow => ({
  mode: "single",
  triggers: [],
  conditions: [],
  actions: blocks,
  add: {
    triggers: { section: "trigger", listPath: ["triggers"] },
    conditions: { section: "condition", listPath: ["conditions"] },
    actions: { section: "action", listPath: ["actions"] },
  },
});

const known = knownEntitiesOf(["input_number.soll", "binary_sensor.fenster", "sensor.t"]);
const names = { "input_number.soll": "Solltemperatur", "binary_sensor.fenster": "Fenster" };

const looksOf = (flow: DisplayFlow) =>
  flow.actions.flatMap((item) => [
    ...item.chips.map((chip) => chip.formulaLook),
    ...item.branches.flatMap((branch) =>
      branch.blocks.flatMap((inner) => inner.chips.map((chip) => chip.formulaLook)),
    ),
  ]);

describe("markFormulaChips (0.17 #7)", () => {
  it("reads the two patterns as words with the entity's name", () => {
    const flow = flowOf([
      block([
        formulaChip("{{ states('input_number.soll') | float }}"),
        formulaChip("{{ is_state('binary_sensor.fenster', 'off') }}"),
      ]),
    ]);

    expect(looksOf(markFormulaChips({ flow, known, names }))).toEqual([
      { kind: "value", name: "Solltemperatur", hasUnknown: false },
      { kind: "off", name: "Fenster", hasUnknown: false },
    ]);
  });

  it("keeps any other formula a formula, also in nested blocks, and marks a typo red", () => {
    const flow = flowOf([
      block(
        [formulaChip("{{ states('sensor.t') | float + 1 }}")],
        [block([formulaChip("{{ is_state('binary_sensor.fenstr', 'on') }}")])],
      ),
    ]);

    expect(looksOf(markFormulaChips({ flow, known, names }))).toEqual([
      { kind: "formula", hasUnknown: false },
      { kind: "on", name: "binary_sensor.fenstr", hasUnknown: true },
    ]);
  });

  it("marks nothing red while the entity list is not loaded", () => {
    const flow = flowOf([block([formulaChip("{{ states('sensor.gibtsnicht') }}")])]);
    expect(looksOf(markFormulaChips({ flow, known: null, names }))).toEqual([
      { kind: "formula", hasUnknown: false },
    ]);
  });

  it("leaves plain values and entities alone, and reads a read-only chip by its text", () => {
    const plain: BlockChip = {
      kind: "value",
      text: "21",
      edit: { ...formulaChip("21").edit!, editor: { type: "number" }, value: 21 },
    };
    const entity: BlockChip = { kind: "entity", text: "{{ x }}" };
    const readOnly: BlockChip = { kind: "value", text: "{{ states('sensor.t') | float }}" };
    const marked = markFormulaChips({
      flow: flowOf([block([plain, entity, readOnly])]),
      known,
      names,
    });

    expect(looksOf(marked)).toEqual([
      undefined,
      undefined,
      { kind: "value", name: "sensor.t", hasUnknown: false },
    ]);
    expect(hasFormula(marked)).toBe(true);
    expect(hasFormula(markFormulaChips({ flow: flowOf([block([plain])]), known, names }))).toBe(
      false,
    );
  });
});

describe("markFormulaChips: same name twice (0.17.3)", () => {
  const flow = flowOf([
    block([
      formulaChip("{{ states('input_number.soll') | float }}"),
      formulaChip("{{ is_state('binary_sensor.fenster', 'off') }}"),
    ]),
  ]);

  it("gives a pattern the ID of its entity when another one has the same name", () => {
    const doubleNameIds = new Set(["input_number.soll", "input_number.soll_2"]);

    expect(looksOf(markFormulaChips({ flow, known, names, doubleNameIds }))).toEqual([
      { kind: "value", name: "Solltemperatur", hasUnknown: false, sameNameId: "input_number.soll" },
      { kind: "off", name: "Fenster", hasUnknown: false },
    ]);
  });

  it("leaves every look as it was without such names", () => {
    const plain = looksOf(markFormulaChips({ flow, known, names }));

    expect(looksOf(markFormulaChips({ flow, known, names, doubleNameIds: new Set() }))).toEqual(
      plain,
    );
    expect(plain.every((look) => look && !("sameNameId" in look))).toBe(true);
  });
});
