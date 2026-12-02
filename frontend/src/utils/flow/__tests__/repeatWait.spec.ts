import { describe, expect, it } from "vitest";

import type { DisplayBlock, Flow } from "@/types/editor";

import { listValue } from "../editValue";
import { toDisplayFlow, type FlowTexts } from "../toDisplayFlow";

const texts: FlowTexts = {
  yes: "ja",
  no: "nein",
  days: "d",
  hours: "h",
  minutes: "min",
  seconds: "s",
  locale: "de",
  percent: (value) => `${value} %`,
  offset: { none: "keiner", before: (value) => `-${value}`, after: (value) => `+${value}` },
  behaviors: {},
  titles: {
    repeat: "Wiederholen",
    template: "Template",
    state_condition: "Zustand ist",
    delay: "Warten",
  },
  labels: {
    count: "Anzahl",
    while: "solange",
    until: "bis",
    for_each: "für jedes",
    sequence: "Ablauf",
    value_template: "Template",
    state: "ist",
    timeout: "höchstens",
    wait_template: "Template",
  },
  choices: {},
  variants: {},
  anyState: "beliebiger Zustand",
  entity: "Entität",
};

function display(actions: unknown[]) {
  const flow: Flow = {
    entityId: "automation.x",
    kind: "automation",
    config: { actions },
    entityNames: { "light.a": "Lampe" },
    isEditable: true,
  };

  return toDisplayFlow({ flow, catalog: null, texts });
}

const actionOf = (action: Record<string, unknown>): DisplayBlock | undefined =>
  display([action]).actions[0];

const IS_ON = { condition: "state", entity_id: "light.a", state: "on" };
const SEQUENCE = [{ delay: "00:00:01" }];

describe("repeat while / until", () => {
  it("shows the conditions as a branch before the sequence, as HA's editor does", () => {
    for (const key of ["while", "until"]) {
      const block = actionOf({ repeat: { [key]: [IS_ON, "{{ true }}"], sequence: SEQUENCE } });

      expect(block?.title).toBe("Wiederholen");
      // No raw text in the sentence any more
      expect(block?.chips).toEqual([]);
      expect(block?.branches.map((branch) => branch.label)).toEqual([texts.labels[key], "Ablauf"]);
      const [conditions] = block?.branches ?? [];
      expect(conditions?.blocks.map((item) => item.id)).toEqual([
        `actions.0.repeat.${key}.0`,
        `actions.0.repeat.${key}.1`,
      ]);
      expect(conditions?.blocks.map((item) => item.title)).toEqual(["Zustand ist", "Template"]);
      // Adding and dropping go into HA's list there
      expect(conditions?.add).toEqual([
        { section: "condition", listPath: ["actions", 0, "repeat", key] },
      ]);
      expect(conditions?.blocks[0]?.position).toEqual({
        listPath: ["actions", 0, "repeat", key],
        index: 0,
        count: 2,
      });
    }
  });

  it("reads a single condition and a template on its own, as HA takes them", () => {
    const single = actionOf({ repeat: { while: IS_ON, sequence: SEQUENCE } });
    expect(single?.branches[0]?.blocks.map((item) => item.title)).toEqual(["Zustand ist"]);
    expect(single?.branches[0]?.blocks[0]?.id).toBe("actions.0.repeat.while.0");

    const template = actionOf({
      repeat: { until: "{{ is_state('light.a', 'on') }}", sequence: [] },
    });
    const [shorthand] = template?.branches[0]?.blocks ?? [];
    expect(shorthand?.title).toBe("Template");
    // Changing it changes the text where it stands (index 0 of a single item is the item itself)
    expect(shorthand?.chips[0]?.edit?.path).toEqual(["actions", 0, "repeat", "until", 0]);
  });

  it("keeps the count in the sentence, and a repeat without conditions has no such branch", () => {
    const counted = actionOf({ repeat: { count: 3, sequence: SEQUENCE } });

    expect(counted?.chips.map((chip) => chip.label)).toEqual(["Anzahl"]);
    expect(counted?.branches.map((branch) => branch.label)).toEqual(["Ablauf"]);
  });

  it("leaves the config as it is (while)", () => {
    const action = { repeat: { while: [IS_ON], sequence: SEQUENCE }, alias: "Schleife" };

    expect(actionOf(action)?.raw).toEqual(action);
  });
});

describe("repeat for each", () => {
  /** The chip of "für jedes" and what applying these rows writes, as the editor and the flow view do it. */
  function forEach(items: unknown) {
    const [chip] = actionOf({ repeat: { for_each: items, sequence: SEQUENCE } })?.chips ?? [];

    return { chip, edit: chip?.edit };
  }

  it("edits texts and numbers one below the other, as a list", () => {
    const { chip, edit } = forEach(["eins", "zwei", 3]);

    expect(chip?.label).toBe("für jedes");
    expect(chip?.text).toBe("eins, zwei, 3");
    expect(edit?.editor).toEqual({ type: "rows", input: "text", names: {} });
    expect(edit?.path).toEqual(["actions", 0, "repeat", "for_each"]);
    // HA needs it: it can be changed, not taken away
    expect(edit?.isRemovable).toBe(false);

    // What the rows write: a number stays a number, and a list stays a list
    const original = ["eins", "zwei", 3];
    expect(listValue({ selected: ["eins", "3", "vier"], original, isTyped: true })).toEqual([
      "eins",
      3,
      "vier",
    ]);
    expect(listValue({ selected: ["10", "25"], original: [10, 20], isTyped: true })).toEqual([
      10, 25,
    ]);
    expect(listValue({ selected: ["eins"], original, isTyped: true })).toEqual(["eins"]);
  });

  it("is never raw text: lists and objects in it read as words, and cannot be changed", () => {
    const { chip, edit } = forEach([
      "eins",
      { name: "drei", wert: 3 },
      [1, 2],
      { a: [1, { b: 2 }] },
    ]);

    expect(chip?.text).toBe("eins, (name: drei, wert: 3), (1, 2), … (1)");
    expect(edit).toBeUndefined();
  });

  it("edits a template as a template", () => {
    const template = "{{ states.light | map(attribute='entity_id') | list }}";
    const { chip, edit } = forEach(template);

    expect(chip?.text).toBe(template);
    expect(edit?.editor.type).toBe("template");
  });

  it("only shows anything else: yes or no, a single value, a list with yes or no in it", () => {
    // Rows would write a list back ([false] for false): HA reads that as something else
    for (const value of [true, false, 3, "eins", [true, "a"], ["a", null]]) {
      const { chip, edit } = forEach(value);

      expect(chip?.label).toBe("für jedes");
      expect(edit).toBeUndefined();
    }
    expect(forEach(false).chip?.text).toBe("nein");
  });
});

describe("durations with templates in their parts", () => {
  const chipOf = (action: Record<string, unknown>, label?: string) =>
    actionOf(action)?.chips.find((chip) => chip.label === label);

  it("read like any duration, the templates in it as written, and cannot be changed", () => {
    const delay = (value: unknown) => actionOf({ delay: value })?.chips[0];

    expect(delay({ minutes: "{{ 5 }}" })?.text).toBe("{{ 5 }} min");
    expect(delay({ minutes: "{{ 5 }}" })?.edit).toBeUndefined();
    expect(delay({ hours: 0, minutes: "{{ m }}", seconds: 30 })?.text).toBe("{{ m }} min 30 s");
    expect(delay({ seconds: "{{ s }}", milliseconds: "{{ ms }}" })?.text).toBe(
      "{{ s }} s {{ ms }} ms",
    );
  });

  it("leave a template of the whole duration, and a plain one, to be changed", () => {
    const whole = actionOf({ delay: "{{ wartezeit }}" })?.chips[0];
    expect(whole?.text).toBe("{{ wartezeit }}");
    expect(whole?.edit?.editor.type).toBe("template");

    const plain = actionOf({ delay: { minutes: 5 } })?.chips[0];
    expect(plain?.text).toBe("5 min");
    expect(plain?.edit?.editor.type).toBe("duration");
  });

  it("read the same as the time limit of a wait", () => {
    const limit = { seconds: "{{ zeitlimit }}" };
    const forTemplate = chipOf({ wait_template: "{{ x }}", timeout: limit }, "höchstens");
    const forTrigger = chipOf(
      { wait_for_trigger: [{ trigger: "event", event_type: "x" }], timeout: limit },
      "höchstens",
    );

    for (const chip of [forTemplate, forTrigger]) {
      expect(chip?.text).toBe("{{ zeitlimit }} s");
      expect(chip?.edit).toBeUndefined();
    }
  });
});

describe("repeat in general", () => {
  it("leaves the config as it is", () => {
    const action = { repeat: { while: [IS_ON], sequence: SEQUENCE }, alias: "Schleife" };
    const block = actionOf(action);

    expect(block?.raw).toEqual(action);
    expect(block?.isUnknown).toBe(false);
  });
});
