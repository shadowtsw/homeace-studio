import { describe, expect, it } from "vitest";

import type { EditorCatalog, EntityOption, Flow } from "@/types/editor";
import { selectorForEdit } from "@/utils/blueprints/ownPlaces";

import { limitsOfTargets, refusedBy } from "../numberLimits";
import { toDisplayFlow, type FlowTexts } from "../toDisplayFlow";

const texts = {
  labels: {},
  titles: {},
  choices: {},
  variants: {},
  behaviors: {},
  offset: { none: "", before: String, after: String },
  percent: String,
  entity: "entity",
  locale: "en",
} as unknown as FlowTexts;

/** As HA 2026.12 describes them. */
const HUGE = { number: { min: 0, max: 9223372036854776000, step: 0.001, mode: "box" } };
const action = (selector: Record<string, unknown>) => ({
  name: "Set value",
  description: null,
  fields: { value: { name: "Value", required: true, selector } },
  target: { entity: [{ domain: ["number"] }] },
});
const catalog = {
  triggers: {},
  conditions: {},
  actions: {
    "number.set_value": action({ text: {} }),
    "input_number.set_value": action(HUGE),
    "input_text.set_value": action({ text: {} }),
  },
} as unknown as EditorCatalog;

const TARGET = { entity_id: "number.offset" };

function editOf(key: string, value: unknown, target: Record<string, unknown> = TARGET) {
  const flow: Flow = {
    entityId: "automation.a",
    kind: "automation",
    config: { actions: [{ action: key, target, data: value === undefined ? {} : { value } }] },
    entityNames: {},
    isEditable: true,
  };
  const [block] = toDisplayFlow({ flow, catalog, texts }).actions;
  return block?.chips.find((chip) => chip.edit?.path.at(-1) === "value")?.edit;
}

describe("the value of a number entity is a number (0.18, Fund 88)", () => {
  const NUMBER = { type: "number", limitsOf: { entityIds: ["number.offset"] } };

  it.each(["number.set_value", "input_number.set_value"])("%s asks its target", (key) => {
    expect(editOf(key, 5)?.editor).toEqual(NUMBER);
    expect(editOf(key, undefined)?.editor).toEqual(NUMBER);
    // A number written as a text opens as one, and stays as it is
    expect(editOf(key, "21.5")).toMatchObject({ editor: NUMBER, value: "21.5" });
  });

  it("keeps the text field for a text that is no number, and the formula window for a formula", () => {
    expect(editOf("number.set_value", "warm")?.editor.type).toBe("text");
    const formula = editOf("number.set_value", "{{ 5 }}");
    expect(formula?.editor.type).toBe("template");
    expect(formula?.variants?.[0]?.editor).toEqual(NUMBER);
  });

  it("leaves other actions alone", () => {
    expect(editOf("input_text.set_value", "21.5")?.editor.type).toBe("text");
  });

  it("asks nobody for a whole area, device, floor or label", () => {
    for (const part of ["area_id", "device_id", "floor_id", "label_id"]) {
      const edit = editOf("number.set_value", 5, { ...TARGET, [part]: "x" });
      expect(edit?.editor).toEqual({ type: "number" });
    }
  });

  it("becomes a number ingredient without the bounds of this one entity", () => {
    const edit = editOf("input_number.set_value", 5);
    expect(edit && selectorForEdit(edit)).toEqual({ kind: "number", options: { mode: "box" } });
  });
});

describe("limitsOfTargets", () => {
  const entity = (entityId: string, limits: EntityOption["limits"], unit: string | null = "°C") =>
    ({ entityId, name: entityId, unit, ...(limits ? { limits } : {}) }) as EntityOption;
  const entities = [
    entity("number.a", { min: 5, max: 30, step: 0.5 }),
    entity("number.b", { min: 10, max: 40, step: 0.5 }),
    entity("number.c", { min: 0, max: 100, step: 1 }, "%"),
    entity("sensor.d", undefined),
    entity("number.half", { min: 0 }),
  ];
  const of = (...entityIds: string[]) => limitsOfTargets({ of: { entityIds }, entities });

  it("takes those of one entity", () => {
    expect(of("number.a").common).toEqual({ min: 5, max: 30, step: 0.5, unit: "°C" });
  });

  it("takes the tightest of several, step and unit only when all have the same", () => {
    expect(of("number.a", "number.b").common).toEqual({ min: 10, max: 30, step: 0.5, unit: "°C" });
    expect(of("number.a", "number.c").common).toEqual({ min: 5, max: 30 });
  });

  it("knows none for an unknown entity, one without bounds, none at all, or an empty ingredient", () => {
    expect(of("number.a", "number.gone").common).toEqual({});
    expect(of("number.a", "sensor.d").common).toEqual({});
    expect(of("number.half").common).toEqual({});
    expect(of().common).toEqual({});
    const source = { entityIds: ["number.a"], isOpen: true };
    expect(limitsOfTargets({ of: source, entities }).common).toEqual({});
    const byDefault = { entityIds: ["number.a"], isDefault: true };
    expect(limitsOfTargets({ of: byDefault, entities }).common).toEqual({});
  });

  it("names the target that refuses a value, with its own bounds", () => {
    const { targets } = of("number.a", "number.b");

    expect(refusedBy(7, targets)).toEqual({ name: "number.b", min: 10, max: 40 });
    expect(refusedBy(35, targets)?.name).toBe("number.a");
    expect(refusedBy(30, targets)).toBeUndefined();
    expect(refusedBy(undefined, targets)).toBeUndefined();
  });
});
