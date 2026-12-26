import { describe, expect, it } from "vitest";

import { inputRef, type Raw } from "@/core/blueprints/import/tree";
import {
  blueprintTree,
  emptyRecipe,
  type Ingredient,
  type IngredientBridge,
  type Recipe,
} from "@/core/blueprints/recipe/recipe";

import { forSaving } from "../forSaving";

const FIXED = "{{ states('sensor.lux') | float(0) > 50 }}";
const READS = "{{ states('sensor.lux') | float(0) > limit }}";
const LATE: IngredientBridge = { variable: "limit" };
const EARLY: IngredientBridge = { variable: "limit", isTriggerVariable: true };

const ingredient = (more: Partial<Ingredient>): Ingredient => ({
  key: "limit",
  name: "Grenze",
  description: "",
  selector: { kind: "number", options: {} },
  field: "number",
  role: "optional",
  default: 50,
  section: null,
  ...more,
});

/** A step reads the ingredient; what the trigger reads is in `flow`. */
const recipe = (flow: Raw, bridges: IngredientBridge[], more: Ingredient[] = []): Recipe => ({
  ...emptyRecipe("automation"),
  name: "Alarm",
  ingredients: [ingredient({ bridges }), ...more],
  flow: { actions: [{ delay: "{{ limit }}" }], ...flow },
});
const template = (value: string) => ({ trigger: "template", value_template: value });
const written = (sent: Recipe) => {
  const { trigger_variables: early, variables: late } = blueprintTree(sent);
  return { early, late };
};

/** HA computes a trigger's formula before `variables` exist (0.17.2, Fund 77). */
describe("an ingredient a trigger's formula reads goes into `trigger_variables`", () => {
  const limit = { limit: inputRef("limit") };

  it("once the formula reads it, and only there: the steps read it too", () => {
    const sent = forSaving(recipe({ triggers: [template(READS)] }, [LATE]));
    expect(written(sent)).toEqual({ early: limit, late: undefined });
  });

  it("in every part of a trigger, in other trigger variables and with the older key", () => {
    const state = { trigger: "state", entity_id: "sensor.lux", for: "{{ limit }}" };
    const flows: Raw[] = [
      { triggers: [state] },
      { trigger: { platform: "template", value_template: READS } },
      { triggers: [], trigger_variables: { double: "{{ limit * 2 }}" } },
    ];
    for (const flow of flows) {
      expect(written(forSaving(recipe(flow, [LATE]))).early).toMatchObject(limit);
    }
  });

  it("in what a place for own triggers starts with", () => {
    const place = ingredient({ key: "own", field: "slot", default: [template(READS)] });
    const own = recipe({ triggers: inputRef("own") }, [LATE], [place]);
    expect(written(forSaving(own)).early).toEqual(limit);
  });

  it("stands there once when it stood in both lists", () => {
    const both = recipe({ triggers: [template(READS)] }, [EARLY, LATE]);
    expect(forSaving(both).ingredients[0]?.bridges).toEqual([EARLY]);
  });

  it("stays as it is when no trigger reads it", () => {
    for (const bridges of [[LATE], [EARLY]]) {
      const own = recipe({ triggers: [template(FIXED)] }, bridges);
      expect(forSaving(own)).toBe(own);
    }
  });
});
