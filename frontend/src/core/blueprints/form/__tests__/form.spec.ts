// Copied from core/blueprints/form/__tests__/form.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import { FIELD_KIND } from "../../import/blueprintFormat";
import { liveResultRequest, dryRunInputForBlueprint } from "../blueprintDryRun";
import { conditionalFormula, CONDITIONAL_PROBLEM, tryOutConditional } from "../conditional";
import { measureCoverage } from "../../import/coverage";
import {
  buildForm,
  FIELD_STATE,
  FORM_GROUP,
  VALUE_KIND,
  VALUE_PROBLEM,
  type FormInput,
} from "../formModel";
import { checkBlueprint } from "../../import/gate";
import { formInputsOf, openWithArea, prefillForArea } from "../prefill";
import { readBlueprint } from "../../import/readBlueprint";
import { recipeFromBlueprint, type Recipe } from "../../recipe/recipe";
import type { EntityFacts } from "../../import/selectors";
import { home, motionLight } from "../../__tests__/fixtures";

function motionRecipe(): Recipe {
  const result = checkBlueprint({ tree: motionLight() });
  if (!result.isOk) throw new Error("fixture refused");
  return recipeFromBlueprint(result.blueprint);
}

describe("buildForm", () => {
  const inputs = formInputsOf(motionRecipe().ingredients);

  it("groups need, can connect and settings", () => {
    const form = buildForm({ inputs, sections: motionRecipe().sections, values: {}, home: home() });
    expect(form.need).toEqual(["motion", "light"]);
    expect(form.plug).toEqual(["extra"]);
    expect(form.settings).toEqual([{ key: null, fields: ["wait", "lux_limit"] }]);
    expect(form.isPlugOpen).toBe(true);
    expect(form.isLarge).toBe(false);
    expect(form.canCreate).toBe(false);
    expect(form.missing).toEqual(["motion", "light"]);
  });

  it("blocks what is missing and warns about what is wrong", () => {
    const form = buildForm({
      inputs,
      sections: [],
      values: {
        motion: "light.kitchen",
        light: { entity_id: "binary_sensor.ghost" },
        wait: 99999,
        lux_limit: "input_number.lux_limit",
      },
      home: home(),
    });
    const field = (key: string) => form.fields.find((item) => item.key === key);

    expect(form.canCreate).toBe(true);
    expect(form.wrong).toEqual(["motion", "light", "wait"]);
    expect(field("motion")?.problems).toEqual([
      { code: VALUE_PROBLEM.wrongKind, params: { value: "light.kitchen" } },
    ]);
    expect(field("light")?.problems).toEqual([
      { code: VALUE_PROBLEM.notInHome, params: { value: "binary_sensor.ghost" } },
    ]);
    expect(field("wait")?.problems).toEqual([
      { code: VALUE_PROBLEM.outOfRange, params: { min: 0, max: 3600 } },
    ]);
    expect(field("lux_limit")).toMatchObject({
      valueKind: VALUE_KIND.helper,
      state: FIELD_STATE.ok,
    });
    expect(field("extra")?.state).toBe(FIELD_STATE.byDefault);
  });

  it("takes a target of any kind as filled in, one that names nothing as missing", () => {
    const stateOf = (light: unknown) =>
      buildForm({ inputs, sections: [], values: { light }, home: home() }).fields.find(
        (item) => item.key === "light",
      )?.state;

    expect(stateOf({ label_id: "deko" })).toBe(FIELD_STATE.ok);
    expect(stateOf({ floor_id: ["ground"], entity_id: [], area_id: null })).toBe(FIELD_STATE.ok);
    expect(stateOf({ entity_id: [], label_id: "" })).toBe(FIELD_STATE.missing);
    expect(stateOf({ exclude: { label_id: "deko" } })).toBe(FIELD_STATE.missing);
  });

  it("warns about a list where one value belongs, and a missing option", () => {
    const form = buildForm({
      inputs: [
        {
          key: "one",
          selector: { kind: "entity", options: {} },
          field: FIELD_KIND.thing,
          isRequired: true,
          section: null,
        },
        {
          key: "pick",
          selector: { kind: "select", options: { options: [{ value: "a", label: "A" }, "b"] } },
          field: FIELD_KIND.select,
          isRequired: true,
          section: null,
        },
      ],
      sections: [],
      values: { one: ["light.hall", "light.kitchen"], pick: "c" },
      home: home(),
    });
    expect(form.fields.map((field) => field.problems.map((problem) => problem.code))).toEqual([
      [VALUE_PROBLEM.notMultiple],
      [VALUE_PROBLEM.notAnOption],
    ]);
  });

  it("takes a list of own steps in a place and a list in a YAML field without a warning", () => {
    const form = buildForm({
      inputs: [
        {
          key: "after",
          selector: { kind: "action", options: {} },
          field: FIELD_KIND.slot,
          isRequired: false,
          section: null,
        },
        {
          key: "colors",
          selector: { kind: "object", options: {} },
          field: FIELD_KIND.yaml,
          isRequired: false,
          section: null,
        },
      ],
      sections: [],
      values: { after: [{ delay: { minutes: 1 } }, { action: "light.turn_off" }], colors: [1, 2] },
      home: home(),
    });
    expect(form.fields.map((field) => field.state)).toEqual([FIELD_STATE.ok, FIELD_STATE.ok]);
    expect(form.wrong).toEqual([]);
  });

  it("follows the author's sections from 13 inputs on", () => {
    const many: FormInput[] = Array.from({ length: 13 }, (_, index) => ({
      key: `n${index}`,
      selector: { kind: "number", options: {} },
      field: FIELD_KIND.number,
      isRequired: false,
      section: index < 3 ? null : "more",
    }));
    const section = {
      key: "more",
      name: "More",
      description: "",
      icon: "",
      collapsed: true,
      inputs: [],
    };
    const form = buildForm({ inputs: many, sections: [section], values: {}, home: home() });
    expect(form.isLarge).toBe(true);
    expect(form.settings.map((item) => [item.key, item.fields.length])).toEqual([
      [null, 3],
      ["more", 10],
    ]);
    expect(form.fields.every((field) => field.group === FORM_GROUP.settings)).toBe(true);
  });
});

describe("open with a room (ground for pool #23)", () => {
  it("suggests what exactly one thing of the room fits, and builds the form", () => {
    const { prefill, form } = openWithArea({
      recipe: motionRecipe(),
      home: home(),
      areaId: "hall",
    });
    expect(prefill.values).toEqual({
      motion: "binary_sensor.hall_motion",
      light: { entity_id: "light.hall" },
    });
    expect(prefill.suggested).toEqual(["motion", "light"]);
    expect(form.canCreate).toBe(true);
  });

  it("suggests nothing when several fit, and never overwrites a given value", () => {
    const prefill = prefillForArea({
      ingredients: motionRecipe().ingredients,
      home: home(),
      areaId: null,
      given: { motion: "binary_sensor.hall_door" },
    });
    expect(prefill.values).toEqual({ motion: "binary_sensor.hall_door" });
    expect(prefill.suggested).toEqual([]);
    expect(prefill.candidates).toEqual({
      motion: ["binary_sensor.hall_motion"],
      light: ["light.hall", "light.kitchen"],
    });
  });
});

describe("a group counts as what its members are (0.17.3)", () => {
  const inputs = formInputsOf(motionRecipe().ingredients);
  const group = (
    memberClasses: EntityFacts["memberClasses"],
    areaId: string | null = null,
  ): EntityFacts => ({
    entityId: "binary_sensor.hall_group",
    deviceClass: null,
    integration: "group",
    deviceId: null,
    areaId,
    memberClasses,
  });
  const homeWith = (entity: EntityFacts) => ({
    ...home(),
    entities: [...home().entities, entity],
  });
  const motionOf = (entity: EntityFacts) =>
    buildForm({
      inputs,
      sections: [],
      values: { motion: entity.entityId, light: { entity_id: "light.hall" } },
      home: homeWith(entity),
    }).fields.find((item) => item.key === "motion");

  it("a group whose members all fit is ok, without a hint", () => {
    expect(motionOf(group(["motion"]))).toMatchObject({ state: FIELD_STATE.ok, problems: [] });
  });

  it("a group with another member is wrong, and creating stays possible", () => {
    const entity = group(["motion", "occupancy"]);
    const form = buildForm({
      inputs,
      sections: [],
      values: { motion: entity.entityId, light: { entity_id: "light.hall" } },
      home: homeWith(entity),
    });

    expect(motionOf(entity)).toMatchObject({
      state: FIELD_STATE.wrong,
      problems: [{ code: VALUE_PROBLEM.wrongKind, params: { value: entity.entityId } }],
    });
    expect(form.canCreate).toBe(true);
  });

  it("a group HA shows no members of is never called wrong", () => {
    expect(motionOf(group(null))).toMatchObject({ state: FIELD_STATE.ok, problems: [] });
  });

  it("opening with a room counts groups: a sensor and a fitting group are two, so no suggestion", () => {
    const prefill = prefillForArea({
      ingredients: motionRecipe().ingredients,
      home: homeWith(group(["motion"], "hall")),
      areaId: "hall",
    });

    expect(prefill.candidates.motion).toEqual([
      "binary_sensor.hall_motion",
      "binary_sensor.hall_group",
    ]);
    expect(prefill.suggested).toEqual(["light"]);
    expect(prefill.values).toEqual({ light: { entity_id: "light.hall" } });
  });

  it("… and the group alone in a room is suggested; one nobody can tell of is not", () => {
    const ingredients = motionRecipe().ingredients;
    const alone = prefillForArea({
      ingredients,
      home: homeWith(group(["motion"], "kitchen")),
      areaId: "kitchen",
    });
    const open = prefillForArea({
      ingredients,
      home: homeWith(group(null, "kitchen")),
      areaId: "kitchen",
    });

    expect(alone.values.motion).toBe("binary_sensor.hall_group");
    expect(alone.suggested).toContain("motion");
    expect(open.candidates.motion).toEqual([]);
    expect(open.suggested).not.toContain("motion");
  });
});

describe("Je nachdem", () => {
  const rows = [
    {
      conditions: [{ condition: "state", entity_id: "person.anna", state: "not_home" }],
      value: { fixed: 17 },
    },
    {
      conditions: [{ condition: "numeric_state", entity_id: "sensor.outside", below: 5 }],
      value: { variable: "cold_temperature" },
    },
  ];

  it("writes one formula, the first row that fits wins", () => {
    expect(conditionalFormula({ rows, otherwise: { fixed: 21 } })).toEqual({
      isOk: true,
      template:
        "{{ 17 if (is_state('person.anna', 'not_home')) else " +
        "(cold_temperature if (states('sensor.outside') | float(0) < 5) else 21) }}",
    });
    expect(
      conditionalFormula({
        rows: [{ conditions: [], value: { fixed: "it's" } }],
        otherwise: { fixed: false },
      }),
    ).toEqual({ isOk: true, template: "{{ 'it\\'s' if true else false }}" });
  });

  it("says what it cannot write", () => {
    expect(conditionalFormula({ rows: [], otherwise: { fixed: 1 } })).toEqual({
      isOk: false,
      problem: CONDITIONAL_PROBLEM.noRows,
    });
    expect(
      conditionalFormula({
        rows: [{ conditions: [{ condition: "sun", after: "sunset" }], value: { fixed: 1 } }],
        otherwise: { fixed: 0 },
      }),
    ).toEqual({ isOk: false, problem: CONDITIONAL_PROBLEM.unsupportedCondition, row: 0 });
    expect(conditionalFormula({ rows, otherwise: { variable: "not a name" } })).toEqual({
      isOk: false,
      problem: CONDITIONAL_PROBLEM.badVariable,
    });
  });

  it("tries the rows out with the dry run", () => {
    const conditional = { rows, otherwise: { fixed: 21 } };
    const away = { "person.anna": { state: "not_home" }, "sensor.outside": { state: "3" } };
    const coldAtHome = { "person.anna": { state: "home" }, "sensor.outside": { state: "3" } };
    const warmAtHome = { "person.anna": { state: "home" }, "sensor.outside": { state: "12" } };

    expect(tryOutConditional({ conditional, states: away }).row).toBe(0);
    expect(tryOutConditional({ conditional, states: coldAtHome }).row).toBe(1);
    expect(tryOutConditional({ conditional, states: warmAtHome }).row).toBe(-1);
  });
});

describe("dry run and live result of a blueprint", () => {
  it("fills the blueprint in before the dry run, or names what is missing", () => {
    const blueprint = readBlueprint(motionLight());
    const base = { states: {}, trigger: { kind: "manual" as const } };

    expect(dryRunInputForBlueprint({ blueprint, values: {}, ...base })).toEqual({
      input: null,
      missing: ["motion", "light"],
    });
    const { input } = dryRunInputForBlueprint({
      blueprint,
      values: { motion: "binary_sensor.a", light: { entity_id: "light.a" } },
      ...base,
    });
    expect(input?.config).toMatchObject({ triggers: [{ entity_id: "binary_sensor.a" }] });
  });

  it("asks HA for a formula's result with the ingredients' values", () => {
    const template = "{{ states('sensor.lux') | float(0) < lux_limit }}";
    expect(liveResultRequest({ template, recipe: motionRecipe(), values: {} })).toEqual({
      template,
      variables: { lux_limit: 30 },
      missing: [],
    });
    expect(
      liveResultRequest({ template, recipe: motionRecipe(), values: { lux_limit: 80 } }).variables,
    ).toEqual({ lux_limit: 80 });
  });
});

describe("measureCoverage", () => {
  it("counts inputs with an own field", () => {
    const covered = readBlueprint(motionLight());
    const tree = motionLight();
    (tree.blueprint.input as Record<string, unknown>).raw = {
      name: "Raw",
      selector: { object: {} },
    };
    const withYaml = readBlueprint(tree);

    const coverage = measureCoverage([covered, withYaml]);
    expect(coverage).toMatchObject({ blueprints: 2, fullyCovered: 1, inputs: 11, covered: 10 });
    expect(coverage.bySelector.object).toEqual({ inputs: 1, isCovered: false });
  });
});
