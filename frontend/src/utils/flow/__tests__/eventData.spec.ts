import { describe, expect, it } from "vitest";

import type { Recipe } from "@/core/blueprints/recipe/recipe";
import type { DisplayBlock, Flow } from "@/types/editor";
import { recipeDisplayFlow } from "@/utils/blueprints/recipeFlow";

import { applyFlowChange } from "../flowChanges";
import { markFormulaChips } from "../markFormulaChips";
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
  offset: { none: "Kein Versatz", before: (d) => d, after: (d) => d },
  behaviors: {},
  titles: {},
  labels: { event_type: "Ereignistyp", event_data: "Ereignis-Daten", context: "Kontext" },
  choices: {},
  variants: {},
  anyState: "beliebiger Zustand",
  entity: "Entität",
};

const BUTTON = {
  trigger: "event",
  event_type: "zha_event",
  event_data: { device_id: "abc", command: "button_2_single", args: [1000, true] },
  context: { user_id: ["u1", "u2"] },
};

function triggerOf(raw: Record<string, unknown>): DisplayBlock {
  const flow: Flow = {
    entityId: "automation.test",
    kind: "automation",
    config: { triggers: [raw] },
    entityNames: {},
    isEditable: true,
  };
  const [block] = toDisplayFlow({ flow, catalog: null, texts }).triggers;
  if (!block) throw new Error("no block");

  return block;
}

const chipOf = (block: DisplayBlock, label: string) =>
  block.chips.find((chip) => chip.label === label);

describe("event triggers: data and context are shown (0.18)", () => {
  it("shows both, nested values readable, and offers no editor", () => {
    const block = triggerOf(BUTTON);

    expect(chipOf(block, "Ereignis-Daten")?.text).toBe(
      "device_id: abc, command: button_2_single, args: (1000, ja)",
    );
    expect(chipOf(block, "Kontext")?.text).toBe("user_id: (u1, u2)");
    expect(chipOf(block, "Ereignis-Daten")?.edit).toBeUndefined();
    expect(chipOf(block, "Kontext")?.edit).toBeUndefined();
  });

  it("keeps every level and every key of a long value", () => {
    const deep = { a: { b: { c: { d: "x".repeat(200) } } } };
    const chip = chipOf(triggerOf({ ...BUTTON, event_data: deep }), "Ereignis-Daten");

    expect(chip?.text).toBe(`a: (b: (c: (d: ${"x".repeat(200)})))`);
    expect(chip?.isCut).toBe(true);
  });

  it("stays a cut text with a formula among the values, not one line of formula", () => {
    const data = { command: "on", user: "{{ states('input_text.user') }}" };
    const flow = { mode: "single", triggers: [triggerOf({ ...BUTTON, event_data: data })] };
    const [block] = markFormulaChips({
      flow: { ...flow, conditions: [], actions: [] } as never,
      known: null,
      names: {},
    }).triggers;
    const chip = block && chipOf(block, "Ereignis-Daten");

    expect(chip?.formulaLook).toBeUndefined();
    expect(chip?.text).toBe("command: on, user: {{ states('input_text.user') }}");
  });

  it("adds nothing for none, an empty mapping or another trigger", () => {
    const bare = { trigger: "event", event_type: "zha_event" };

    expect(triggerOf(bare).chips).toHaveLength(1);
    expect(triggerOf({ ...bare, event_data: {}, context: {} }).chips).toHaveLength(1);
    expect(triggerOf({ trigger: "homeassistant", event: "start" }).chips).toHaveLength(1);
  });

  it("keeps data and context through a new event type, a description and switching off", () => {
    let config: Record<string, unknown> = { triggers: [BUTTON] };
    const listPath = ["triggers"];
    const typeEdit = chipOf(triggerOf(BUTTON), "Ereignistyp")?.edit;
    if (!typeEdit) throw new Error("no editor for the event type");

    for (const change of [
      { type: "set" as const, path: typeEdit.path, value: "other_event" },
      { type: "set" as const, path: ["triggers", 0, "alias"], value: "Taste 2" },
      { type: "toggle" as const, listPath, index: 0 },
    ]) {
      config = applyFlowChange({ config, change });
    }

    expect(config.triggers).toEqual([
      { ...BUTTON, event_type: "other_event", alias: "Taste 2", enabled: false },
    ]);
  });

  it("names a blueprint's ingredient inside the data and keeps the other keys", () => {
    const recipe: Recipe = {
      domain: "automation",
      name: "Taste",
      description: "",
      ingredients: [{ key: "remote", name: "Fernbedienung", selector: { device: {} } }],
      flow: {
        triggers: [
          {
            trigger: "event",
            event_type: "zha_event",
            event_data: { device_id: { "!input": "remote" }, command: "on" },
          },
        ],
        actions: [],
      },
    } as unknown as Recipe;

    const [block] = recipeDisplayFlow({ recipe, entityNames: {}, catalog: null, texts }).triggers;
    const chip = block && chipOf(block, "Ereignis-Daten");

    expect(chip?.text).toBe("device_id: Fernbedienung, command: on");
    expect(chip?.input).toBeUndefined();
  });
});
