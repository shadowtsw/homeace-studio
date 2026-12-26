import { describe, expect, it } from "vitest";

import { substitute } from "@/core/blueprints/form/substitute";
import { inputRef, type Raw } from "@/core/blueprints/import/tree";
import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import type { Run, RunStep } from "@/services/tracesService";
import { recipeDisplayFlow } from "@/utils/blueprints/recipeFlow";
import { toDisplayFlow, type FlowTexts } from "@/utils/flow/toDisplayFlow";

import { blueprintRunStatesFor, ranAsBlueprint } from "../blueprintRunStates";

const texts = {
  yes: "ja",
  no: "nein",
  days: "d",
  hours: "h",
  minutes: "min",
  seconds: "s",
  locale: "de",
  percent: (value: unknown) => `${String(value)} %`,
  offset: { none: "keiner", before: (v: string) => `-${v}`, after: (v: string) => `+${v}` },
  behaviors: {},
  titles: {},
  labels: {},
  choices: {},
  variants: {},
  anyState: "beliebig",
  entity: "Entität",
} as unknown as FlowTexts;

const slot = (key: string, kind: "action" | "trigger" | "condition"): Ingredient => ({
  key,
  name: key,
  description: "",
  selector: { kind, options: {} },
  field: "slot",
  role: "optional",
  section: null,
  default: [],
});
const thing = (key: string): Ingredient => ({
  key,
  name: key,
  description: "",
  selector: { kind: "entity", options: {} },
  field: "thing",
  role: "required",
  section: null,
});

const on = (name: string): Raw => ({
  action: "input_boolean.turn_on",
  target: { entity_id: `input_boolean.${name}` },
});
const pressed = (name: string): Raw => ({
  trigger: "state",
  entity_id: `input_boolean.${name}`,
  to: "on",
});
const isOn = (name: string): Raw => ({
  condition: "state",
  entity_id: `input_boolean.${name}`,
  state: "on",
});

const recipeOf = (flow: Raw, ingredients: Ingredient[]): Recipe => ({
  formatVersion: 1,
  domain: "automation",
  name: "Test",
  description: "",
  author: "",
  sourceUrl: "",
  minVersion: "",
  sections: [],
  ingredients,
  flow,
});

/** What HA hands out for an automation made from the recipe with these values. */
function ranConfig(recipe: Recipe, values: Raw, own: Raw = {}): Raw {
  const inputs = recipe.ingredients.map((item) => ({
    key: item.key,
    hasDefault: "default" in item,
    default: item.default,
  }));
  const { config } = substitute({ body: recipe.flow, inputs: inputs as never, values, own });
  if (!config) throw new Error("a value is missing");
  return config;
}

const step = (path: string, result: RunStep["result"] = null): RunStep => ({
  path,
  at: "2026-12-23T10:00:00Z",
  result,
  error: null,
});
const runOf = (paths: (string | RunStep)[]): Run => {
  const steps = paths.map((item) => (typeof item === "string" ? step(item) : item));
  return {
    runId: "1",
    startedAt: "2026-12-23T10:00:00Z",
    finishedAt: "2026-12-23T10:00:01Z",
    result: "finished",
    lastStep: steps[steps.length - 1]?.path ?? null,
    error: null,
    start: {
      triggerIndex: 0,
      entityId: null,
      from: null,
      to: null,
      description: null,
      by: "trigger",
    },
    configAtRun: "current",
    steps,
  };
};

/** The marks a run leaves on the blueprint's flow: block id → status. */
function marksOf({
  recipe,
  values,
  paths,
  ran,
}: {
  recipe: Recipe;
  values: Raw;
  paths: (string | RunStep)[];
  /** The config as HA handed it out in the lab, where it differs from the blueprint filled in. */
  ran?: Raw;
}) {
  const config = ran ?? ranConfig(recipe, values);
  const flow = recipeDisplayFlow({ recipe, entityNames: {}, catalog: null, texts });
  const ranFlow = toDisplayFlow({
    catalog: null,
    texts,
    flow: { entityId: "", kind: "automation", config, entityNames: {}, isEditable: false },
  });
  const { states, isComplete } = blueprintRunStatesFor({
    run: runOf(paths),
    flow,
    blueprint: recipe.flow,
    ranFlow,
  });

  return {
    isFitting: ranAsBlueprint({ blueprint: recipe.flow, ran: config }),
    isComplete,
    marks: Object.fromEntries([...states].map(([id, state]) => [id, state.status])),
    states,
  };
}

/** Fixed steps around every kind of place: plain, a step of its own, a whole branch. */
const PLACES = recipeOf(
  {
    triggers: [pressed("t0"), inputRef("extra"), pressed("t2")],
    conditions: [isOn("c1"), inputRef("checks"), isOn("c2")],
    actions: [
      on("l1"),
      { sequence: inputRef("steps") },
      on("l2"),
      // oxlint-disable-next-line unicorn/no-thenable
      { if: [isOn("c1")], then: inputRef("steps"), else: [on("l3")] },
      {
        choose: [{ conditions: [isOn("c1")], sequence: [on("l4"), inputRef("steps"), on("l5")] }],
        default: [on("l6")],
      },
      inputRef("steps"),
      on("l7"),
    ],
  },
  [slot("extra", "trigger"), slot("checks", "condition"), slot("steps", "action")],
);
const PLACES_VALUES = { extra: [pressed("t5"), pressed("t6")], steps: [on("l8"), on("l9")] };
/** A run of it as HA records one: the paths of the lab (HA 2026.12.3 and 2025.8.0). */
const PLACES_RUN = [
  "trigger/0",
  step("condition/0", { result: true }),
  "action/0",
  "action/1",
  "action/1/sequence/0",
  "action/1/sequence/1",
  "action/2",
  step("action/3", { choice: "then" }),
  step("action/3/if/condition/0", { result: true }),
  "action/3/then/0",
  "action/3/then/1",
  step("action/4", { choice: 0 }),
  step("action/4/choose/0/conditions/0", { result: true }),
  "action/4/choose/0/sequence/0",
];

/** A blueprint as older files spell it: `trigger:`, `platform:`, `action:`, `service:`. */
const OLD_SPELLING = recipeOf(
  {
    trigger: [{ platform: "state", entity_id: inputRef("button"), to: "on" }],
    condition: [isOn("c1")],
    action: [
      { service: "input_boolean.turn_on", target: { entity_id: "input_boolean.l1" } },
      { sequence: inputRef("steps") },
      { service: "input_boolean.turn_on", target: { entity_id: "input_boolean.l2" } },
    ],
  },
  [thing("button"), slot("steps", "action")],
);
/**
 * What HA handed out for an automation made from it (lab, HA 2026.12.3 and 2025.8.0): the sections
 * and `service` in the newer spelling, `platform` as the file has it, the keys in another order.
 */
const OLD_SPELLING_RAN: Raw = {
  triggers: [{ platform: "state", entity_id: "input_boolean.t1", to: "on" }],
  actions: [
    { target: { entity_id: "input_boolean.l1" }, action: "input_boolean.turn_on" },
    { sequence: [on("l4"), on("l5")] },
    { target: { entity_id: "input_boolean.l2" }, action: "input_boolean.turn_on" },
  ],
  conditions: [isOn("c1")],
  id: "s20101",
  alias: "S201 base-old",
};

describe("blueprintRunStatesFor: a run on the flow of a blueprint (0.17.3, Fund 55)", () => {
  const { marks, isComplete, isFitting } = marksOf({
    recipe: PLACES,
    values: PLACES_VALUES,
    paths: PLACES_RUN,
  });

  it("marks the blocks before a place", () => {
    expect(marks).toMatchObject({
      "triggers.0": "fired",
      "conditions.0": "passed",
      "actions.0": "done",
    });
  });

  it("never marks a place itself, whatever form it has", () => {
    for (const place of ["triggers.1", "conditions.1", "actions.1", "actions.3.then.0"]) {
      expect(marks).not.toHaveProperty([place]);
    }
    expect(marks).not.toHaveProperty(["actions.4.choose.0.sequence.1"]);
    expect(marks).not.toHaveProperty(["actions.5"]);
  });

  it("marks nothing after a plain place in the same list", () => {
    expect(marks).not.toHaveProperty(["triggers.2"]);
    expect(marks).not.toHaveProperty(["conditions.2"]);
    expect(marks).not.toHaveProperty(["actions.4.choose.0.sequence.2"]);
    expect(marks).not.toHaveProperty(["actions.6"]);
  });

  it("goes on after a place that is a step of its own (- sequence: !input …)", () => {
    expect(marks["actions.2"]).toBe("done");
    expect(marks["actions.3"]).toBe("done");
  });

  it("marks the branches of a block without a place before them", () => {
    expect(marks).toMatchObject({
      "actions.3.if.0": "passed",
      "actions.3.else.0": "notTaken",
      "actions.4": "done",
      "actions.4.choose.0.conditions.0": "passed",
      "actions.4.choose.0.sequence.0": "done",
      "actions.4.default.0": "notTaken",
    });
  });

  it("says that blocks stay without a mark, and that HA runs what the blueprint shows", () => {
    expect(isComplete).toBe(false);
    expect(isFitting).toBe(true);
  });

  it("marks every block of a blueprint without a place, in the words of the filled-in flow", () => {
    const recipe = recipeOf(
      {
        triggers: [{ trigger: "state", entity_id: inputRef("button"), to: "on" }],
        conditions: [{ condition: "state", entity_id: inputRef("lamp"), state: "off" }],
        actions: [{ action: "light.turn_on", target: { entity_id: inputRef("lamp") } }],
      },
      [thing("button"), thing("lamp")],
    );
    const result = marksOf({
      recipe,
      values: { button: "binary_sensor.door", lamp: "light.hall" },
      paths: [
        "trigger/0",
        step("condition/0", { result: true }),
        step("condition/0/entity_id/0", { result: true, state: "off", wanted_state: "off" }),
        "action/0",
      ],
    });

    expect(result.isComplete).toBe(true);
    expect(result.marks).toEqual({
      "triggers.0": "fired",
      "conditions.0": "passed",
      "actions.0": "done",
    });
    // Whose state HA compared comes from the value filled in, not from the place
    expect(result.states.get("conditions.0")?.of).toEqual({ entityIds: ["light.hall"] });
  });

  it("marks the triggers around a place in a list of its own (- triggers: !input …), counted as HA counts", () => {
    const recipe = recipeOf(
      {
        triggers: [pressed("t0"), { triggers: inputRef("extra") }, pressed("t2")],
        actions: [on("l1")],
      },
      [slot("extra", "trigger")],
    );
    const result = marksOf({
      recipe,
      values: { extra: [pressed("t5"), pressed("t6")] },
      paths: ["trigger/3", "action/0"],
    });

    // The lab: with two triggers in the place, the fixed one after it is "trigger/3"
    expect(result.marks).toEqual({
      "triggers.0": "notFired",
      "triggers.1": "notFired",
      "triggers.2": "fired",
      "actions.0": "done",
    });
    expect(result.isComplete).toBe(false);

    // One of the place's own triggers: the list around the place fired, the place says nothing
    const own = marksOf({
      recipe,
      values: { extra: [pressed("t5"), pressed("t6")] },
      paths: ["trigger/2", "action/0"],
    });
    expect(own.marks).toMatchObject({ "triggers.1": "fired", "triggers.2": "notFired" });
    expect(own.marks).not.toHaveProperty(["triggers.1.triggers.0"]);
  });

  it("marks nothing where an ingredient that is no place for own steps stands for a list", () => {
    const recipe = recipeOf(
      {
        triggers: [pressed("t0")],
        conditions: inputRef("checks"),
        actions: [
          on("l1"),
          // oxlint-disable-next-line unicorn/no-thenable
          { if: [isOn("c1")], then: inputRef("steps"), else: [on("l3")] },
          { parallel: inputRef("steps") },
          on("l2"),
        ],
      },
      [thing("checks"), thing("steps")],
    );
    const result = marksOf({
      recipe,
      values: { checks: [isOn("c1"), isOn("c2")], steps: [on("l8"), on("l9")] },
      paths: [
        "trigger/0",
        step("condition/0", { result: true }),
        step("condition/1", { result: true }),
        "action/0",
        step("action/1", { choice: "then" }),
        step("action/1/if/condition/0", { result: true }),
        "action/1/then/0",
        "action/1/then/1",
        "action/2",
        "action/2/parallel/0/sequence/0",
        "action/3",
      ],
    });

    expect(result.marks).toEqual({
      "triggers.0": "fired",
      "actions.0": "done",
      "actions.1": "done",
      "actions.1.if.0": "passed",
      "actions.1.else.0": "notTaken",
      "actions.2": "done",
      "actions.3": "done",
    });
    expect(result.isComplete).toBe(false);
  });

  it("marks a blueprint in HA's older spelling, whose config HA hands out in the newer one", () => {
    const result = marksOf({
      recipe: OLD_SPELLING,
      values: {},
      ran: OLD_SPELLING_RAN,
      paths: [
        "trigger/0",
        step("condition/0", { result: true }),
        "action/0",
        "action/1",
        "action/1/sequence/0",
        "action/1/sequence/1",
        "action/2",
      ],
    });

    expect(result.isFitting).toBe(true);
    expect(result.marks).toEqual({
      "trigger.0": "fired",
      "condition.0": "passed",
      "action.0": "done",
      "action.2": "done",
    });
  });
});

describe("ranAsBlueprint: HA runs the blocks the blueprint shows", () => {
  it("holds whatever stands in the places: steps, one step, nothing", () => {
    for (const steps of [[on("l8"), on("l9")], on("l8"), [], null]) {
      const ran = ranConfig(PLACES, { ...PLACES_VALUES, steps });
      expect(ranAsBlueprint({ blueprint: PLACES.flow, ran })).toBe(true);
    }
  });

  it("does not hold when the automation has own actions beside the blueprint (HA lets them win)", () => {
    const ran = ranConfig(PLACES, PLACES_VALUES, { alias: "Mine", actions: [on("l1")] });

    expect(ranAsBlueprint({ blueprint: PLACES.flow, ran })).toBe(false);
  });

  it("does not hold for own triggers of the same shape with other values", () => {
    const blueprint = { triggers: [pressed("t0")], actions: [on("l1")] };
    const ran = { alias: "Mine", triggers: [pressed("t9")], actions: [on("l1")] };

    expect(ranAsBlueprint({ blueprint, ran })).toBe(false);
  });

  it("does not hold for another version of the blueprint: a step more, a key less", () => {
    const ran = ranConfig(PLACES, PLACES_VALUES);
    const more = { ...PLACES.flow, actions: [...(PLACES.flow.actions as unknown[]), on("l1")] };
    const less = { ...PLACES.flow, conditions: [{ condition: "state", state: "on" }] };

    expect(ranAsBlueprint({ blueprint: more, ran })).toBe(false);
    expect(ranAsBlueprint({ blueprint: less, ran })).toBe(false);
  });

  it("holds in either spelling of HA, and still tells other steps apart there", () => {
    expect(ranAsBlueprint({ blueprint: OLD_SPELLING.flow, ran: OLD_SPELLING_RAN })).toBe(true);

    const other = { ...OLD_SPELLING_RAN, actions: [on("l1"), { sequence: [] }, on("l3")] };
    expect(ranAsBlueprint({ blueprint: OLD_SPELLING.flow, ran: other })).toBe(false);
    // A file in the newer spelling against a config in the older one (an HA before the renaming)
    const older = { trigger: [{ platform: "state", entity_id: "a.b" }], action: [] };
    const newer = { triggers: [{ trigger: "state", entity_id: "a.b" }], actions: [] };
    expect(ranAsBlueprint({ blueprint: newer, ran: older })).toBe(true);
  });

  it("looks at the blocks only: name, mode and variables beside them do not count", () => {
    const ran = { ...ranConfig(PLACES, PLACES_VALUES), alias: "Flur", mode: "restart", id: "17" };

    expect(ranAsBlueprint({ blueprint: { ...PLACES.flow, variables: { a: 1 } }, ran })).toBe(true);
  });

  it("holds for a script, whose steps stand under sequence", () => {
    const blueprint = { sequence: [on("l1"), { sequence: inputRef("steps") }] };

    expect(ranAsBlueprint({ blueprint, ran: { sequence: [on("l1"), { sequence: [] }] } })).toBe(
      true,
    );
    expect(ranAsBlueprint({ blueprint, ran: { sequence: [on("l2"), { sequence: [] }] } })).toBe(
      false,
    );
  });
});
