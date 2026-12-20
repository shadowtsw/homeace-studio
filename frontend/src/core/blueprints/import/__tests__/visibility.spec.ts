// Copied from core/blueprints/import/__tests__/visibility.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import { GATE_PROBLEM, type GateResult } from "../blueprintFormat";
import { buildForm, FIELD_STATE } from "../../form/formModel";
import { checkBlueprint } from "../gate";
import { formInputsOf } from "../../form/prefill";
import { blueprintTree, fillRecipe, recipeFromBlueprint } from "../../recipe/recipe";
import {
  combineVisible,
  conditionHolds,
  hiddenInputs,
  MAX_VISIBLE_CONDITIONS,
  MAX_VISIBLE_TEXT_LENGTH,
  MAX_VISIBLE_VALUES,
  readVisible,
  VISIBLE_PROBLEM,
  visibilityInputs,
} from "../visibility";
import { withoutEmptyValues } from "../selectors";
import { home } from "../../__tests__/fixtures";

/**
 * A cover blueprint in the style of a widely used community one (rebuilt, the original has no
 * licence): sections, `visible` on inputs as one condition and as a list, every operator, and a
 * `visible` on a whole section.
 */
function coverBlueprint() {
  return {
    blueprint: {
      name: "Cover automation",
      domain: "automation",
      input: {
        cover: { name: "Cover", selector: { entity: { filter: [{ domain: "cover" }] } } },
        morning_section: {
          name: "Morning",
          input: {
            morning_enabled: {
              name: "Open in the morning",
              default: false,
              selector: { boolean: {} },
            },
            morning_time: {
              name: "Morning time",
              default: "07:00:00",
              visible: { field: "morning_enabled", value: true },
              selector: { time: {} },
            },
            morning_use_sun: {
              name: "Follow the sun",
              default: false,
              visible: { field: "morning_enabled", value: true },
              selector: { boolean: {} },
            },
            morning_sun_offset: {
              name: "Sun offset",
              default: 0,
              visible: [
                { field: "morning_enabled", value: true },
                { field: "morning_use_sun", value: true },
              ],
              selector: { number: { min: -120, max: 120 } },
            },
          },
        },
        shading_section: {
          name: "Shading",
          visible: { field: "mode", operator: "in", value: ["summer", "always"] },
          input: {
            mode: {
              name: "Mode",
              default: "off",
              selector: { select: { options: ["off", "summer", "always"] } },
            },
            sun_sensor: {
              name: "Sun sensor",
              visible: { field: "mode", operator: "not_eq", value: "off" },
              selector: { entity: { filter: [{ domain: "sensor" }] } },
            },
          },
        },
        note_target: {
          name: "Notify",
          default: "",
          selector: { text: {} },
        },
        note_title: {
          name: "Title",
          default: "Cover",
          visible: { field: "note_target", operator: "exists" },
          selector: { text: {} },
        },
        note_skipped: {
          name: "Without notification",
          default: true,
          visible: { field: "note_target", operator: "not_exists" },
          selector: { boolean: {} },
        },
        never: { name: "Never", default: 1, visible: false, selector: { number: {} } },
      },
    },
    triggers: [{ trigger: "time", at: { "!input": "morning_time" } }],
    actions: [
      { action: "cover.open_cover", target: { entity_id: { "!input": "cover" } } },
      { delay: { minutes: { "!input": "morning_sun_offset" } } },
      { event: "x", event_data: { use: { "!input": "morning_use_sun" } } },
      { event: "y", event_data: { mode: { "!input": "mode" }, sun: { "!input": "sun_sensor" } } },
      {
        event: "z",
        event_data: {
          to: { "!input": "note_target" },
          title: { "!input": "note_title" },
          skipped: { "!input": "note_skipped" },
          never: { "!input": "never" },
          on: { "!input": "morning_enabled" },
        },
      },
    ],
  };
}

const problemsOf = (result: GateResult) => (result.isOk ? [] : result.problems);

function recipe() {
  const result = checkBlueprint({ tree: coverBlueprint() });
  if (!result.isOk) throw new Error(JSON.stringify(result.problems));
  return recipeFromBlueprint(result.blueprint);
}

describe("readVisible", () => {
  it("takes HA's three forms and keeps them as written", () => {
    expect(readVisible(true, "v").visible).toBe(true);
    expect(readVisible(false, "v").visible).toBe(false);
    expect(readVisible({ field: "a", value: 1 }, "v").visible).toEqual({ field: "a", value: 1 });
    expect(readVisible([], "v").visible).toEqual([]);
    const all = [
      { field: "a", operator: "eq", value: "x" },
      { field: "a", operator: "not_eq", value: 2.5 },
      { field: "a", operator: "in", value: ["x", 1, true] },
      { field: "a", operator: "not_in", value: [] },
      { field: "a", operator: "exists" },
      { field: "a", operator: "not_exists" },
    ];
    expect(readVisible(all, "v")).toEqual({ visible: all, problems: [] });
  });

  it("hands back a fresh copy", () => {
    const raw = { field: "a", operator: "in", value: ["x"] };
    const { visible } = readVisible(raw, "v");
    (raw.value as string[]).push("y");
    expect(visible).toEqual({ field: "a", operator: "in", value: ["x"] });
  });

  it.each([
    ["null", null, VISIBLE_PROBLEM.wrongType, "v"],
    ["a text", "yes", VISIBLE_PROBLEM.wrongType, "v"],
    ["a number", 1, VISIBLE_PROBLEM.wrongType, "v"],
    ["a list item that is no condition", [true], VISIBLE_PROBLEM.wrongType, "v.0"],
    ["an unknown key", { field: "a", value: 1, when: 1 }, VISIBLE_PROBLEM.unknownKey, "v.when"],
    ["no field", { value: 1 }, VISIBLE_PROBLEM.badField, "v.field"],
    ["a field that is no text", { field: 3, value: 1 }, VISIBLE_PROBLEM.badField, "v.field"],
    ["an empty field", { field: "", value: 1 }, VISIBLE_PROBLEM.badField, "v.field"],
    ["a long field", { field: "a".repeat(101), value: 1 }, VISIBLE_PROBLEM.badField, "v.field"],
    [
      "an unknown operator",
      { field: "a", operator: "gt", value: 1 },
      VISIBLE_PROBLEM.badOperator,
      "v.operator",
    ],
    ["eq without value", { field: "a" }, VISIBLE_PROBLEM.badValue, "v.value"],
    ["eq with a list", { field: "a", value: [1] }, VISIBLE_PROBLEM.badValue, "v.value"],
    ["eq with null", { field: "a", value: null }, VISIBLE_PROBLEM.badValue, "v.value"],
    ["eq with a mapping", { field: "a", value: { b: 1 } }, VISIBLE_PROBLEM.badValue, "v.value"],
    [
      "in with a scalar",
      { field: "a", operator: "in", value: 1 },
      VISIBLE_PROBLEM.badValue,
      "v.value",
    ],
    [
      "in with a list in the list",
      { field: "a", operator: "in", value: [[1]] },
      VISIBLE_PROBLEM.badValue,
      "v.value",
    ],
    [
      "exists with a value",
      { field: "a", operator: "exists", value: 1 },
      VISIBLE_PROBLEM.unknownKey,
      "v.value",
    ],
    [
      "a text too long",
      { field: "a", value: "x".repeat(MAX_VISIBLE_TEXT_LENGTH + 1) },
      VISIBLE_PROBLEM.badValue,
      "v.value",
    ],
  ])("refuses %s", (_name, raw, reason, path) => {
    const result = readVisible(raw, "v");
    expect(result.visible).toBeNull();
    expect(result.problems).toContainEqual({ reason, path });
  });

  it("refuses more conditions or values than allowed", () => {
    const many = Array.from({ length: MAX_VISIBLE_CONDITIONS + 1 }, () => ({
      field: "a",
      value: 1,
    }));
    expect(readVisible(many, "v").problems).toEqual([{ reason: VISIBLE_PROBLEM.limit, path: "v" }]);
    const values = Array.from({ length: MAX_VISIBLE_VALUES + 1 }, (_, index) => index);
    expect(readVisible({ field: "a", operator: "in", value: values }, "v").problems).toEqual([
      { reason: VISIBLE_PROBLEM.limit, path: "v.value" },
    ]);
  });
});

describe("evaluating like HA", () => {
  it("combines a section's and an input's visible like _combine_visible", () => {
    const a = { field: "a", value: 1 };
    const b = { field: "b", value: 2 };
    expect(combineVisible(undefined, undefined)).toBe(true);
    expect(combineVisible(true, a)).toEqual([a]);
    expect(combineVisible(a, [b])).toEqual([a, b]);
    expect(combineVisible(a, false)).toBe(false);
    expect(combineVisible([], true)).toBe(true);
  });

  it("compares like Python: True == 1, 1 == 1.0, a text only equals a text", () => {
    expect(conditionHolds({ field: "a", value: true }, { a: 1 })).toBe(true);
    expect(conditionHolds({ field: "a", value: 0 }, { a: false })).toBe(true);
    expect(conditionHolds({ field: "a", value: "1" }, { a: 1 })).toBe(false);
    expect(conditionHolds({ field: "a", value: true }, {})).toBe(false);
    expect(conditionHolds({ field: "a", operator: "not_eq", value: true }, {})).toBe(true);
    expect(conditionHolds({ field: "a", operator: "in", value: ["x", 2] }, { a: 2 })).toBe(true);
    expect(conditionHolds({ field: "a", operator: "not_in", value: ["x"] }, { a: ["x"] })).toBe(
      true,
    );
  });

  it("counts only nothing and an empty text as not there", () => {
    const exists = { field: "a", operator: "exists" as const };
    expect(conditionHolds(exists, {})).toBe(false);
    expect(conditionHolds(exists, { a: null })).toBe(false);
    expect(conditionHolds(exists, { a: "" })).toBe(false);
    expect(conditionHolds(exists, { a: 0 })).toBe(true);
    expect(conditionHolds(exists, { a: false })).toBe(true);
    expect(conditionHolds(exists, { a: [] })).toBe(true);
  });

  it("fills in defaults, and a hidden input reads as absent to the others", () => {
    const inputs = visibilityInputs({
      inputs: [
        { key: "on", hasDefault: true, default: false, section: null },
        {
          key: "time",
          hasDefault: true,
          default: "07:00",
          section: null,
          visible: { field: "on", value: true },
        },
        {
          key: "late",
          hasDefault: false,
          section: null,
          visible: { field: "time", operator: "exists" },
        },
      ],
      sections: [],
    });
    expect([...hiddenInputs({ inputs, values: {} })]).toEqual(["time", "late"]);
    expect([...hiddenInputs({ inputs, values: { on: true } })]).toEqual([]);
  });

  it("never reaches the prototype through a field name", () => {
    const inputs = visibilityInputs({
      inputs: [
        {
          key: "x",
          hasDefault: false,
          section: null,
          visible: { field: "__proto__", operator: "exists" },
        },
      ],
      sections: [],
    });
    expect([...hiddenInputs({ inputs, values: {} })]).toEqual(["x"]);
  });
});

describe("the gate and the recipe", () => {
  it("takes visible on inputs and sections (the community case was refused 49 times)", () => {
    const result = checkBlueprint({ tree: coverBlueprint() });
    expect(problemsOf(result)).toEqual([]);
    if (!result.isOk) return;
    const time = result.blueprint.inputs.find((input) => input.key === "morning_time");
    expect(time?.visible).toEqual({ field: "morning_enabled", value: true });
    const shading = result.blueprint.sections.find((section) => section.key === "shading_section");
    expect(shading?.visible).toEqual({
      field: "mode",
      operator: "in",
      value: ["summer", "always"],
    });
  });

  it("refuses a visible HA would refuse, with its own code, path and reason", () => {
    const tree = coverBlueprint();
    (tree.blueprint.input.morning_section.input.morning_time as Record<string, unknown>).visible = {
      field: "morning_enabled",
      operator: "gt",
      value: 1,
    };
    (tree.blueprint.input.shading_section as Record<string, unknown>).visible = "always";
    expect(problemsOf(checkBlueprint({ tree }))).toEqual([
      {
        code: GATE_PROBLEM.badVisible,
        path: "blueprint.input.morning_section.input.morning_time.visible.operator",
        params: { reason: VISIBLE_PROBLEM.badOperator },
      },
      {
        code: GATE_PROBLEM.badVisible,
        path: "blueprint.input.shading_section.visible",
        params: { reason: VISIBLE_PROBLEM.wrongType },
      },
    ]);
  });

  it("still refuses other unknown keys of an input", () => {
    const tree = coverBlueprint();
    (tree.blueprint.input.cover as Record<string, unknown>).hidden_when = "x";
    expect(problemsOf(checkBlueprint({ tree }))).toEqual([
      {
        code: GATE_PROBLEM.unknownKey,
        path: "blueprint.input.cover.hidden_when",
        params: { key: "hidden_when" },
      },
    ]);
  });

  it("writes every visible again exactly as it was read (round trip)", () => {
    const written = blueprintTree(recipe());
    expect(written.blueprint).toEqual(
      expect.objectContaining({ input: expect.anything() as unknown }),
    );
    const original = coverBlueprint().blueprint.input;
    const input = (written.blueprint as { input: typeof original }).input;
    for (const key of ["morning_time", "morning_use_sun", "morning_sun_offset"] as const) {
      expect(input.morning_section.input[key].visible).toEqual(
        original.morning_section.input[key].visible,
      );
    }
    expect(input.shading_section.visible).toEqual(original.shading_section.visible);
    expect(input.shading_section.input.sun_sensor.visible).toEqual(
      original.shading_section.input.sun_sensor.visible,
    );
    expect(input.note_title.visible).toEqual(original.note_title.visible);
    expect(input.never.visible).toBe(false);
    expect(input.cover).not.toHaveProperty("visible");

    // Read back: the same recipe
    const again = checkBlueprint({ tree: written });
    expect(again.isOk && recipeFromBlueprint(again.blueprint)).toEqual(recipe());
  });
});

describe("filling in", () => {
  it("runs a hidden input with its default like HA, whatever value it has", () => {
    const filled = fillRecipe({
      recipe: recipe(),
      values: { cover: "cover.living", morning_time: "06:00:00", never: 5, mode: "off" },
    });
    expect(filled.missing).toEqual([]);
    const config = filled.config as {
      triggers: { at: unknown }[];
      actions: { event_data?: Record<string, unknown> }[];
    };
    // morning_enabled is false by default: the time is hidden and HA takes the default
    expect(config.triggers[0]!.at).toBe("07:00:00");
    expect(config.actions[4]!.event_data!.never).toBe(1);
    // A hidden required input is not missing; it runs with nothing
    expect(config.actions[3]!.event_data!.sun).toBeNull();
  });

  it("asks for a required input only while it is shown", () => {
    const form = (values: Record<string, unknown>) =>
      buildForm({
        inputs: formInputsOf(recipe().ingredients),
        sections: recipe().sections,
        values,
        home: home(),
      });

    const off = form({ cover: "cover.living" });
    expect(off.missing).toEqual([]);
    expect(off.canCreate).toBe(true);
    expect(off.hidden).toEqual(
      expect.arrayContaining(["morning_time", "morning_sun_offset", "mode", "sun_sensor", "never"]),
    );
    expect(off.fields.find((field) => field.key === "sun_sensor")?.state).toBe(FIELD_STATE.hidden);
    expect(off.need).toEqual(["cover"]);
    expect([...off.plug, ...off.settings.flatMap((section) => section.fields)]).not.toContain(
      "morning_time",
    );

    const summer = form({ cover: "cover.living", mode: "summer", morning_enabled: true });
    expect(summer.missing).toEqual(["sun_sensor"]);
    expect(summer.need).toEqual(["cover", "sun_sensor"]);
    expect(summer.hidden).not.toContain("morning_time");

    // An empty text is no value: "exists" does not hold
    expect(form({ note_target: "" }).hidden).toContain("note_title");
    expect(form({ note_target: "phone" }).hidden).toContain("note_skipped");
  });

  it("shows every input where the whole recipe is looked at or edited", () => {
    const form = buildForm({
      inputs: formInputsOf(recipe().ingredients),
      sections: recipe().sections,
      values: {},
      home: home(),
      isVisibleApplied: false,
    });
    expect(form.hidden).toEqual([]);
    expect(form.need).toEqual(["cover", "sun_sensor"]);
  });
});

describe("withoutEmptyValues", () => {
  it("leaves out nothing-values (undefined, null, empty text, list and object), keeps 0 and false", () => {
    const values = { a: "", b: [], c: null, d: 0, e: false, f: "x", g: {}, h: undefined };
    expect(withoutEmptyValues({ values, inputs: [] })).toEqual({ d: 0, e: false, f: "x" });
  });

  it("leaves out a target that names nothing, not one with a label or the same value elsewhere", () => {
    const nothing = { entity_id: [] };
    const label = { label_id: "deko" };
    const input = (key: string, kind: string) => ({ key, selector: { kind, options: {} } });
    const inputs = [input("a", "target"), input("b", "target"), input("c", "object")];

    expect(withoutEmptyValues({ values: { a: nothing, b: label, c: nothing }, inputs })).toEqual({
      b: label,
      c: nothing,
    });
  });
});
