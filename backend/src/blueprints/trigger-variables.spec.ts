import type { Recipe } from "../core/blueprints/recipe/recipe";
import { movePlanFor } from "./own/own-plan";
import { fixedOnlyOf } from "./trigger-variables";

/** A blueprint whose template trigger reads the ingredient "Limit". */
const recipe = (isTriggerVariable = true): Recipe => ({
  formatVersion: 1,
  domain: "automation",
  name: "Hall light",
  description: "",
  author: "",
  sourceUrl: "",
  minVersion: "",
  ingredients: [
    {
      key: "limit",
      name: "Limit",
      description: "",
      selector: { kind: "number", options: {} },
      field: "number",
      role: "optional",
      default: 50,
      section: null,
      bridges: [{ variable: "limit_value", isTriggerVariable }],
    },
  ],
  sections: [],
  flow: {
    triggers: [{ trigger: "template", value_template: "{{ limit_value > 3 }}" }],
    actions: [],
  },
});

const usedIn = (value: string) => fixedOnlyOf(recipe(), { limit: value })?.reason ?? null;
const said = (name: string) => `Use of '${name}' is not supported in limited templates`;

describe("an ingredient a trigger reads needs a fixed value (0.17.2, Fund 77)", () => {
  it("names the ingredient that takes its value from a helper", () => {
    expect(fixedOnlyOf(recipe(), { limit: "{{ states('input_number.x') | float(0) }}" })).toEqual({
      name: "Limit",
      reason: said("states"),
    });
  });

  it("finds a function called, as a filter, as a test and by its dots", () => {
    expect(usedIn("{{ 'input_number.x' | has_value }}")).toBe(said("has_value"));
    expect(usedIn("{{ 'a.b' is is_state('on') }}")).toBe(said("is_state"));
    expect(usedIn("{{ states.light.hall.state }}")).toBe(said("states"));
    expect(usedIn("{% set t = now() %}{{ t.hour }}")).toBe(said("now"));
    expect(usedIn("{{ floor_name('light.hall') }}")).toBe(said("floor_name"));
    expect(usedIn("{{ 'kitchen' | label_id }}")).toBe(said("label_id"));
    expect(usedIn("{{ device_name('a.b') }}")).toBe(said("device_name"));
    expect(usedIn("{{ 1 }} {{ 'it\\'s' ~ now() }}")).toBe(said("now"));
  });

  it("takes what HA computes there: plain values, words in a text, a comment, own names", () => {
    expect(usedIn("{{ 20 + 30 }} states(")).toBeNull();
    expect(usedIn("{{ 'states(x)' | length }}")).toBeNull();
    expect(usedIn("{# {{ states('a.b') }} was here #}{{ 5 }}")).toBeNull();
    expect(usedIn("{% set states_now = 3 %}{{ states_now }}")).toBeNull();
    expect(fixedOnlyOf(recipe(), { limit: 30 })).toBeNull();
  });

  it("reads a text of unclosed brackets or quotes once, not once per bracket", () => {
    // Counted, not timed: a search from every bracket to the end would be 20,000 of them
    const search = jest.spyOn(String.prototype, "indexOf");
    try {
      expect(usedIn("{{ ".repeat(20_000))).toBeNull();
      expect(search.mock.calls.filter(([wanted]) => wanted === "}}")).toHaveLength(1);
    } finally {
      search.mockRestore();
    }
    expect(usedIn(`{{ '${"\\'".repeat(20_000)} }}`)).toBeNull();
  });

  it("leaves a variable alone that is read after the trigger", () => {
    const later = fixedOnlyOf(recipe(false), { limit: "{{ states('input_number.x') }}" });
    expect(later).toBeNull();
  });

  it("says so where an automation is moved onto the newest version", () => {
    const helper = "{{ states('input_number.x') | float(0) }}";
    expect(movePlanFor(recipe(), { limit: helper })).toEqual({
      missing: [],
      unused: [],
      refusal: `Limit: ${said("states")}`,
      why: { kind: "fixedOnly", name: "Limit", reason: said("states") },
    });
    expect(movePlanFor(recipe(), { limit: 30 }).refusal).toBeNull();
  });

  it("follows HA when the automation brings its own trigger_variables (0.17.3, Fund 87)", () => {
    const helper = { limit: "{{ states('input_number.x') | float(0) }}" };
    const stored = { use_blueprint: {}, trigger_variables: { limit_value: 40 } };
    expect(fixedOnlyOf(recipe(), helper, { trigger_variables: { limit_value: 40 } })).toBeNull();
    expect(movePlanFor(recipe(), helper, stored).refusal).toBeNull();
    // Its own `variables` replace nothing a trigger reads
    expect(fixedOnlyOf(recipe(), helper, { variables: { limit_value: 40 } })).not.toBeNull();
  });
});
