// Copied from core/blueprints/recipe/__tests__/recipe.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import { FIELD_KIND, PLACE_KIND } from "../../import/blueprintFormat";
import { checkBlueprint } from "../../import/gate";
import { readBlueprint } from "../../import/readBlueprint";
import {
  blueprintTree,
  emptyRecipe,
  fillRecipe,
  fixIngredient,
  INGREDIENT_ROLE,
  makeIngredient,
  RECIPE_PROBLEM,
  recipeFromAutomation,
  recipeFromBlueprint,
  selectorForThing,
  thingsIn,
  withThingsAsIngredients,
  type Recipe,
  type ThingFound,
} from "../recipe";
import { keyFromName } from "../ingredientKey";
import { valueAt } from "../../import/tree";
import { motionLight, terraceLight } from "../../__tests__/fixtures";

function motionRecipe(): Recipe {
  const result = checkBlueprint({ tree: motionLight() });
  if (!result.isOk) throw new Error("fixture refused");
  return recipeFromBlueprint(result.blueprint);
}

/** Names a found thing for its key: the entity ID, or the kind for a target. */
const nameOf = (thing: ThingFound) =>
  typeof thing.value === "string" ? thing.value : `${thing.kind} ${thing.paths[0] ?? ""}`;

describe("readBlueprint", () => {
  it("reads inputs flat with their section, places and formulas", () => {
    const model = readBlueprint(motionLight());

    expect(
      model.inputs.map((input) => [input.key, input.field, input.hasDefault, input.section]),
    ).toEqual([
      ["motion", FIELD_KIND.thing, false, null],
      ["light", FIELD_KIND.thing, false, null],
      ["wait", FIELD_KIND.number, true, "timing"],
      ["lux_limit", FIELD_KIND.number, true, "timing"],
      ["extra", FIELD_KIND.slot, true, null],
    ]);
    expect(model.sections).toEqual([
      {
        key: "timing",
        name: "Timing",
        description: "",
        icon: "",
        collapsed: true,
        inputs: ["wait", "lux_limit"],
      },
    ]);
    expect(model.places).toEqual([
      {
        input: "lux_limit",
        path: "variables.lux_limit",
        kind: PLACE_KIND.variable,
        variable: "lux_limit",
      },
      { input: "motion", path: "triggers.0.entity_id", kind: PLACE_KIND.value },
      { input: "light", path: "actions.0.target", kind: PLACE_KIND.value },
      { input: "motion", path: "actions.1.wait_for_trigger.0.entity_id", kind: PLACE_KIND.value },
      { input: "wait", path: "actions.2.delay", kind: PLACE_KIND.value },
      { input: "light", path: "actions.3.target", kind: PLACE_KIND.value },
      { input: "extra", path: "actions.4.sequence", kind: PLACE_KIND.whole },
    ]);
    expect(model.formulas).toEqual([
      { path: "conditions.0.value_template", inputs: ["lux_limit"] },
    ]);
    expect(model.minVersion).toBe("2024.6.0");
    expect(model.unused).toEqual([]);
    expect(model.undefinedInputs).toEqual([]);
  });

  it("names inputs that are defined but unused, and used but undefined", () => {
    const tree = motionLight() as Record<string, unknown>;
    tree.actions = [{ delay: { "!input": "ghost" } }];
    const model = readBlueprint(tree);
    expect(model.unused).toEqual(["light", "wait", "extra"]);
    expect(model.undefinedInputs).toEqual(["ghost"]);
  });
});

describe("recipe from a blueprint and back", () => {
  it("keeps the bridge with the ingredient and leaves it out of the flow", () => {
    const recipe = motionRecipe();
    const luxLimit = recipe.ingredients.find((ingredient) => ingredient.key === "lux_limit");
    expect(luxLimit?.bridges).toEqual([{ variable: "lux_limit" }]);
    expect(recipe.flow.variables).toBeUndefined();
    expect(recipe.ingredients.map((ingredient) => ingredient.role)).toEqual([
      "required",
      "required",
      "optional",
      "optional",
      "optional",
    ]);
  });

  it("writes the same blueprint again, sections where the author had them", () => {
    const tree = blueprintTree(motionRecipe());
    expect(tree).toEqual(motionLight());
    const header = tree.blueprint as { input: Record<string, unknown> };
    expect(Object.keys(header.input)).toEqual(["motion", "light", "timing", "extra"]);
    expect(Object.keys(tree).slice(0, 3)).toEqual(["blueprint", "mode", "variables"]);
  });

  it("fills in like HA: values, defaults, own keys on top", () => {
    const filled = fillRecipe({
      recipe: motionRecipe(),
      values: { motion: "binary_sensor.hall_motion", light: { entity_id: "light.hall" } },
      own: { alias: "Hall light", use_blueprint: { path: "x.yaml" } },
    });

    expect(filled.missing).toEqual([]);
    expect(filled.config).toMatchObject({
      alias: "Hall light",
      variables: { lux_limit: 30 },
      triggers: [{ trigger: "state", entity_id: "binary_sensor.hall_motion", to: "on" }],
      actions: [
        { action: "light.turn_on", target: { entity_id: "light.hall" } },
        expect.anything(),
        { delay: 120 },
        expect.anything(),
        { sequence: [] },
      ],
    });
    expect(filled.config?.use_blueprint).toBeUndefined();
  });

  it("names what is missing instead of filling in", () => {
    const filled = fillRecipe({ recipe: motionRecipe(), values: {} });
    expect(filled).toEqual({ config: null, missing: ["motion", "light"] });
  });
});

describe("recipe from an automation and back (round trip)", () => {
  it("makes every thing an ingredient and gives the same automation again", () => {
    const config = terraceLight();
    const { recipe, values, skipped } = withThingsAsIngredients({
      recipe: recipeFromAutomation({ config, domain: "automation" }),
      nameOf,
      deviceClassOf: (entityId) => (entityId.startsWith("binary_sensor.") ? "motion" : null),
    });

    expect(skipped).toEqual([]);
    expect(recipe.ingredients.map((ingredient) => [ingredient.key, ingredient.selector])).toEqual([
      [
        "binary_sensor_terrace_motion",
        {
          kind: "entity",
          options: { filter: [{ domain: "binary_sensor", device_class: "motion" }] },
        },
      ],
      ["light_terrace", { kind: "entity", options: { filter: [{ domain: "light" }] } }],
    ]);
    // The lamp of the condition and of both actions is one ingredient with three places
    expect(valueAt(recipe.flow, "conditions.1.entity_id")).toEqual({ "!input": "light_terrace" });
    expect(valueAt(recipe.flow, "actions.0.target")).toEqual({
      entity_id: { "!input": "light_terrace" },
    });
    expect(valueAt(recipe.flow, "actions.2.target.entity_id")).toEqual({
      "!input": "light_terrace",
    });
    // Places are named by the ingredient, never by the entity ID (ground for pool #24)
    expect(JSON.stringify(recipe.flow)).not.toContain("binary_sensor.terrace_motion");
    expect(recipe.name).toBe("Terrace light on motion");

    const filled = fillRecipe({
      recipe,
      values,
      own: { id: config.id, alias: config.alias, description: config.description },
    });
    expect(filled.config).toEqual(config);
  });

  it("keeps a target that names more than entities as a target of its own", () => {
    const config = {
      alias: "Evening",
      triggers: [{ trigger: "time", at: "19:00:00" }],
      conditions: [{ condition: "state", entity_id: "light.hall", state: "off" }],
      actions: [
        { action: "light.turn_on", target: { entity_id: "light.hall", area_id: "kitchen" } },
        { action: "light.turn_off", target: { entity_id: "all" } },
      ],
    };
    const { recipe, values } = withThingsAsIngredients({
      recipe: recipeFromAutomation({ config, domain: "automation" }),
      nameOf,
    });

    expect(recipe.ingredients.map((item) => item.selector.kind)).toEqual(["entity", "target"]);
    expect(valueAt(recipe.flow, "actions.1.target")).toEqual({ entity_id: "all" });
    const filled = fillRecipe({ recipe, values, own: { alias: config.alias } });
    expect(filled.config).toEqual(config);
  });

  it("keeps the device of a block that names its entity by registry ID fixed (Geräte-Falle)", () => {
    const registryId = "1e4ea60065a394995ba50a725468864e";
    const config = {
      alias: "Floor lamp follows the ceiling light",
      triggers: [
        {
          trigger: "device",
          device_id: "ceiling",
          domain: "light",
          entity_id: registryId,
          type: "turned_on",
        },
      ],
      conditions: [
        {
          condition: "device",
          device_id: "floor",
          domain: "light",
          entity_id: "light.floor",
          type: "is_off",
        },
      ],
      actions: [{ device_id: "floor", domain: "light", entity_id: registryId, type: "turn_on" }],
    };
    const { recipe, values } = withThingsAsIngredients({
      recipe: recipeFromAutomation({ config, domain: "automation" }),
      nameOf,
    });

    // HA acts on the registry ID whatever device is chosen: the device stays with it
    expect(valueAt(recipe.flow, "triggers.0.device_id")).toBe("ceiling");
    expect(valueAt(recipe.flow, "actions.0.device_id")).toBe("floor");
    // A device block with a plain entity ID: the entity alone is the ingredient (Demo-Fund 1)
    expect(recipe.ingredients.map((item) => item.selector.kind)).toEqual(["entity"]);
    expect(valueAt(recipe.flow, "conditions.0.device_id")).toBe("floor");
    expect(thingsIn(recipe.flow)).toEqual([]);
    const filled = fillRecipe({ recipe, values, own: { alias: config.alias } });
    expect(filled.config).toEqual(config);
  });

  it("keeps the device of a block next to a plain entity fixed; the entity is the ingredient", () => {
    const config = {
      alias: "Hall",
      triggers: [{ trigger: "time", at: "07:00:00" }],
      conditions: [
        {
          condition: "device",
          device_id: "floor",
          domain: "light",
          entity_id: "light.floor",
          type: "is_off",
        },
      ],
      actions: [
        // No device block (no `type`): its device stays an ingredient
        { action: "x.y", data: { device_id: "box", entity_id: "light.floor" } },
      ],
    };
    const { recipe, values } = withThingsAsIngredients({
      recipe: recipeFromAutomation({ config, domain: "automation" }),
      nameOf,
    });

    // HA checks only the entity (lab 13.12.): a device ingredient there would change nothing
    expect(recipe.ingredients.map((item) => [item.key, item.selector.kind])).toEqual([
      ["light_floor", "entity"],
      ["box", "device"],
    ]);
    expect(valueAt(recipe.flow, "conditions.0.device_id")).toBe("floor");
    expect(valueAt(recipe.flow, "conditions.0.entity_id")).toEqual({ "!input": "light_floor" });
    // Made once, nothing new to find; the round trip gives the automation back
    expect(thingsIn(recipe.flow)).toEqual([]);
    expect(fillRecipe({ recipe, values, own: { alias: "Hall" } }).config).toEqual(config);
  });

  it("makes a list of entities in a target and the same list elsewhere one ingredient", () => {
    const lights = ["light.hall", "light.stairs"];
    const config = {
      alias: "Night",
      triggers: [{ trigger: "state", entity_id: lights, to: "on" }],
      actions: [{ action: "light.turn_off", target: { entity_id: lights } }],
    };
    const { recipe, values } = withThingsAsIngredients({
      recipe: recipeFromAutomation({ config, domain: "automation" }),
      nameOf,
    });

    expect(recipe.ingredients).toHaveLength(1);
    expect(recipe.ingredients[0]?.selector.options).toMatchObject({ multiple: true });
    const filled = fillRecipe({ recipe, values, own: { alias: config.alias } });
    expect(filled.config).toEqual(config);
  });

  it("makes a button's event entity an ingredient, the kind of event stays (Fund 13)", () => {
    const config = {
      alias: "Somrig",
      triggers: [
        {
          trigger: "event.received",
          target: { entity_id: "event.somrig_action" },
          options: { event_type: ["1_short_release"] },
        },
      ],
      actions: [{ action: "light.toggle", target: { entity_id: "light.hall" } }],
    };
    const { recipe, values, skipped } = withThingsAsIngredients({
      recipe: recipeFromAutomation({ config, domain: "automation" }),
      nameOf,
    });

    expect(skipped).toEqual([]);
    expect(recipe.ingredients.map((item) => item.selector)).toEqual([
      { kind: "entity", options: { filter: [{ domain: "event" }] } },
      { kind: "entity", options: { filter: [{ domain: "light" }] } },
    ]);
    expect(valueAt(recipe.flow, "triggers.0.options")).toEqual({
      event_type: ["1_short_release"],
    });
    expect(values).toEqual({
      event_somrig_action: "event.somrig_action",
      light_hall: "light.hall",
    });
    const filled = fillRecipe({ recipe, values, own: { alias: config.alias } });
    expect(filled.config).toEqual(config);
  });

  it("reads a quoted entity in a formula by a variable, and fills it back in", () => {
    const config = {
      alias: "Hall",
      triggers: [{ trigger: "time", at: "07:00:00" }],
      conditions: [{ condition: "template", value_template: "{{ is_state('light.hall', 'on') }}" }],
      actions: [{ action: "light.turn_off", target: { entity_id: "light.kitchen" } }],
    };
    const { recipe, values } = withThingsAsIngredients({
      recipe: recipeFromAutomation({ config, domain: "automation" }),
      nameOf,
    });

    const hall = recipe.ingredients.find((ingredient) => ingredient.key === "light_hall");
    expect(hall?.bridges).toEqual([{ variable: "light_hall" }]);
    expect(recipe.flow.conditions).toEqual([
      { condition: "template", value_template: "{{ is_state(light_hall, 'on') }}" },
    ]);

    const filled = fillRecipe({ recipe, values, own: { alias: "Hall" } });
    expect(filled.config).toEqual({
      ...config,
      variables: { light_hall: "light.hall" },
      conditions: [{ condition: "template", value_template: "{{ is_state(light_hall, 'on') }}" }],
    });
  });

  it("puts the bridge into trigger_variables for a template trigger", () => {
    const config = {
      triggers: [
        {
          trigger: "template",
          value_template:
            "{{ is_state('sun.sun', 'below_horizon') and is_state('light.hall', 'off') }}",
        },
      ],
      actions: [],
    };
    const { recipe } = withThingsAsIngredients({
      recipe: recipeFromAutomation({ config, domain: "automation" }),
      nameOf,
    });
    expect(recipe.ingredients[0]?.bridges).toEqual([
      { variable: "light_hall", isTriggerVariable: true },
    ]);
    // HA's own entities are the same in every home: they stay fixed
    expect(JSON.stringify(recipe.flow)).toContain("'sun.sun'");
    expect(blueprintTree(recipe).trigger_variables).toEqual({
      light_hall: { "!input": "light_hall" },
    });
  });
});

describe("making and fixing ingredients", () => {
  it("makes a limit and a time setting and fills them in again (R36-6 round trip)", () => {
    const config = {
      alias: "Rollladen",
      triggers: [
        { trigger: "numeric_state", entity_id: "sensor.lux", below: 30 },
        { trigger: "time", at: "07:00:00" },
      ],
      conditions: [],
      actions: [{ action: "cover.close_cover", target: { entity_id: "cover.wohnzimmer" } }],
    };
    let recipe = recipeFromAutomation({ config, domain: "automation" });
    for (const [key, kind, path, value] of [
      ["grenze", "number", "triggers.0.below", 30],
      ["uhrzeit", "time", "triggers.1.at", "07:00:00"],
    ] as const) {
      const change = makeIngredient(recipe, {
        key,
        name: key,
        selector: { kind, options: {} },
        role: INGREDIENT_ROLE.optional,
        paths: [path],
        default: value,
      });
      if (!change.isOk) throw new Error(change.problem);
      recipe = change.recipe;
    }

    const tree = blueprintTree(recipe) as { triggers: unknown[] };
    expect(tree.triggers).toEqual([
      { trigger: "numeric_state", entity_id: "sensor.lux", below: { "!input": "grenze" } },
      { trigger: "time", at: { "!input": "uhrzeit" } },
    ]);
    // Optional with the old value as default: filled in unchanged, or with new values
    expect(fillRecipe({ recipe, values: {}, own: { alias: config.alias } }).config).toEqual(config);
    const changed = fillRecipe({
      recipe,
      values: { grenze: 25, uhrzeit: "06:45:00" },
      own: { alias: config.alias },
    }).config as { triggers: Record<string, unknown>[] };
    expect([changed.triggers[0]?.below, changed.triggers[1]?.at]).toEqual([25, "06:45:00"]);
  });

  it("refuses different values, taken keys and missing places", () => {
    const recipe = recipeFromAutomation({ config: terraceLight(), domain: "automation" });
    const base = { name: "X", selector: { kind: "text", options: {} }, role: "required" as const };

    expect(
      makeIngredient(recipe, { ...base, key: "x", paths: ["mode", "conditions.0.after"] }),
    ).toEqual({ isOk: false, problem: RECIPE_PROBLEM.differentValues });
    expect(makeIngredient(recipe, { ...base, key: "x", paths: ["nothing.here"] })).toEqual({
      isOk: false,
      problem: RECIPE_PROBLEM.noValue,
    });
    expect(makeIngredient(recipe, { ...base, key: "bad key", paths: ["mode"] })).toEqual({
      isOk: false,
      problem: RECIPE_PROBLEM.badKey,
    });
  });

  it("turns a value into an ingredient and fixes it again", () => {
    const recipe = recipeFromAutomation({ config: terraceLight(), domain: "automation" });
    const made = makeIngredient(recipe, {
      key: "brightness",
      name: "Brightness",
      selector: { kind: "number", options: { min: 1, max: 100 } },
      role: "optional",
      default: 50,
      paths: ["actions.0.data.brightness_pct"],
    });
    expect(made.isOk).toBe(true);
    if (!made.isOk) return;
    expect(made.value).toBe(70);
    expect(valueAt(made.recipe.flow, "actions.0.data")).toEqual({
      brightness_pct: { "!input": "brightness" },
    });

    const fixed = fixIngredient(made.recipe, { key: "brightness", value: 40 });
    expect(fixed.isOk).toBe(true);
    if (!fixed.isOk) return;
    expect(fixed.recipe.ingredients).toEqual([]);
    expect(valueAt(fixed.recipe.flow, "actions.0.data")).toEqual({ brightness_pct: 40 });
  });

  it("never fixes things or places for own steps", () => {
    const recipe = motionRecipe();
    expect(fixIngredient(recipe, { key: "motion", value: "binary_sensor.x" })).toEqual({
      isOk: false,
      problem: RECIPE_PROBLEM.thingNeverFixed,
    });
    expect(fixIngredient(recipe, { key: "extra", value: [] })).toEqual({
      isOk: false,
      problem: RECIPE_PROBLEM.slotNeverFixed,
    });
  });

  it("keeps the variable when a formula ingredient is fixed", () => {
    const fixed = fixIngredient(motionRecipe(), { key: "lux_limit", value: 12 });
    expect(fixed.isOk).toBe(true);
    if (!fixed.isOk) return;
    expect(fixed.recipe.flow.variables).toEqual({ lux_limit: 12 });
    expect(fixed.recipe.sections[0]?.inputs).toEqual(["wait"]);
  });
});

describe("helpers in place of a value (R36-7)", () => {
  // Review "Wecker" and "Rollladen Lux": a time at a helper's time, a limit at a helper's number
  const config = {
    alias: "Wecker",
    triggers: [
      { trigger: "time", at: "input_datetime.weckzeit" },
      { trigger: "numeric_state", entity_id: "sensor.lux", above: "input_number.lux_schwelle" },
      { trigger: "numeric_state", entity_id: "sensor.lux", below: 20.5 },
      { trigger: "time", at: ["07:00:00", "input_datetime.weckzeit"] },
    ],
    conditions: [
      { condition: "state", entity_id: "input_select.modus", state: "input_select.wunsch" },
      { condition: "state", entity_id: "light.flur", state: "on" },
      { condition: "time", after: "input_datetime.weckzeit", before: "22:00:00" },
    ],
    actions: [{ action: "light.turn_on", target: { entity_id: "light.flur" } }],
  };

  it("finds them as things, one thing for the same helper at several places", () => {
    const helpers = thingsIn(config).filter((thing) => String(thing.value).startsWith("input_"));
    expect(helpers.map((thing) => [thing.value, thing.paths])).toEqual([
      ["input_datetime.weckzeit", ["triggers.0.at", "conditions.2.after"]],
      ["input_number.lux_schwelle", ["triggers.1.above"]],
      ["input_select.modus", ["conditions.0.entity_id"]],
      ["input_select.wunsch", ["conditions.0.state"]],
    ]);
  });

  it("leaves numbers, times, plain states and a list of a time and a helper alone", () => {
    const values = thingsIn(config).flatMap((thing) => thing.paths);
    expect(values).not.toContain("triggers.2.below");
    expect(values).not.toContain("triggers.3.at");
    expect(values).not.toContain("conditions.1.state");
    expect(values).not.toContain("conditions.2.before");
  });

  it("makes each a required ingredient with its domain as filter, and fills in as before", () => {
    const { recipe, values } = withThingsAsIngredients({
      recipe: recipeFromAutomation({ config, domain: "automation" }),
      nameOf: (thing) => String(thing.value),
    });
    const wake = recipe.ingredients.find((item) => item.name === "input_datetime.weckzeit");

    expect(wake?.role).toBe(INGREDIENT_ROLE.required);
    expect(wake?.selector).toEqual({
      kind: "entity",
      options: { filter: [{ domain: "input_datetime" }] },
    });
    expect(valueAt(recipe.flow, "triggers.0.at")).toEqual({ "!input": wake?.key });
    expect(fillRecipe({ recipe, values, own: { alias: config.alias } }).config).toEqual(config);
  });
});

describe("things in a flow", () => {
  it("finds entities, targets and formulas, and names other mentions", () => {
    const things = thingsIn({
      triggers: [{ trigger: "state", entity_id: ["light.a", "light.b"] }],
      actions: [
        { action: "light.turn_on", target: { area_id: "hall" } },
        {
          action: "notify.x",
          data: {
            message: "{{ states.light.a.state }} {{ is_state('sun.sun', 'above_horizon') }}",
          },
        },
        { device_id: "abc123", domain: "zha", type: "turn_on" },
      ],
    });
    expect(things.map((thing) => [thing.kind, thing.value, thing.paths])).toEqual([
      ["entity", ["light.a", "light.b"], ["triggers.0.entity_id"]],
      ["target", { area_id: "hall" }, ["actions.0.target"]],
      ["device", "abc123", ["actions.2.device_id"]],
    ]);
    expect(
      thingsIn({
        actions: [{ entity_id: "light.a" }, { data: { m: "{{ states.light.a.state }}" } }],
      })[0]?.otherFormulaPaths,
    ).toEqual(["actions.1.data.m"]);
  });

  it("filters a device's picker by the domains of its blocks (Demo-Fund 1)", () => {
    // A plain entity keeps its device fixed (test above); an entity as formula leaves it a thing
    const entity = "{{ e }}";
    const things = thingsIn({
      triggers: [
        { trigger: "device", device_id: "lamp", domain: "light", entity_id: entity, type: "x" },
        { trigger: "device", device_id: "plug", domain: "switch", entity_id: entity, type: "x" },
        { trigger: "device", device_id: "plug", domain: "sensor", entity_id: entity, type: "x" },
      ],
      actions: [
        { device_id: "phone", domain: "mobile_app", type: "notify" },
        { device_id: "lamp", domain: "{{ d }}", entity_id: entity, type: "turn_on" },
        // No device block (no `type`), and a device block without `domain`: nothing to filter by
        { action: "x.y", data: { device_id: "box", domain: "zha" } },
        { device_id: "remote", type: "remote_button_short_press" },
      ],
    });
    const selectorOf = (id: string) => {
      const thing = things.find((item) => item.kind === "device" && item.value === id);
      return thing ? selectorForThing(thing) : null;
    };

    // One domain, one filter; a formula as domain adds none
    expect(selectorOf("lamp")).toEqual({
      kind: "device",
      options: { entity: [{ domain: "light" }] },
    });
    // Several domains: several filters, HA joins them with "or"
    expect(selectorOf("plug")?.options).toEqual({
      entity: [{ domain: "switch" }, { domain: "sensor" }],
    });
    // A device block without an entity names its integration there: only its devices
    expect(selectorOf("phone")).toEqual({
      kind: "device",
      options: { filter: [{ integration: "mobile_app" }] },
    });
    // Nothing to go by: any device, as before
    expect(selectorOf("box")).toEqual({ kind: "device", options: {} });
    expect(selectorOf("remote")).toEqual({ kind: "device", options: {} });
  });

  it("makes keys from names", () => {
    expect(keyFromName("Bewegungsmelder Flur", [])).toBe("bewegungsmelder_flur");
    expect(keyFromName("Größe", [])).toBe("groesse");
    expect(keyFromName("1st light", [])).toBe("input_1st_light");
    expect(keyFromName("Lamp", ["lamp", "lamp_2"])).toBe("lamp_3");
    expect(keyFromName("!!!", [])).toBe("input");
    expect(keyFromName("!!!", ["input"])).toBe("input_2");
    expect(keyFromName("1. Etage", [])).toBe("input_1_etage");
  });

  it("starts an empty recipe per domain", () => {
    expect(emptyRecipe().flow).toEqual({ triggers: [], conditions: [], actions: [] });
    expect(emptyRecipe("script").flow).toEqual({ sequence: [] });
  });
});

describe("thingsIn: a zone and a scene are things too (counter-review G6)", () => {
  const flow = {
    triggers: [{ trigger: "zone", entity_id: "person.anna", zone: "zone.work", event: "enter" }],
    conditions: [{ condition: "zone", entity_id: "person.anna", zone: "zone.home" }],
    actions: [{ scene: "scene.abend" }, { variables: { constructor: "light.x" } }],
  };

  it("names zone.work and scene.abend; zone.home stays fixed as in every home", () => {
    const found = thingsIn(flow).map((thing) => [thing.kind, thing.value, thing.paths]);

    expect(found).toEqual(
      expect.arrayContaining([
        ["entity", "zone.work", ["triggers.0.zone"]],
        ["entity", "scene.abend", ["actions.0.scene"]],
      ]),
    );
    expect(found.map(([, value]) => value)).not.toContain("zone.home");
  });

  it("takes no key from the prototype of the list of keys", () => {
    const paths = thingsIn(flow).flatMap((thing) => thing.paths);

    expect(paths).not.toContain("actions.1.variables.constructor");
  });
});

describe("the order of variables (0.18, Fund 177)", () => {
  const INPUT = { input_a: { selector: { number: {} } }, input_b: { selector: { number: {} } } };
  const treeWith = (variables: Record<string, unknown>) => ({
    blueprint: { name: "Order", domain: "automation", input: INPUT },
    variables,
    actions: [],
  });
  const recipeWith = (variables: Record<string, unknown>) =>
    recipeFromBlueprint(readBlueprint(treeWith(variables)));
  const orderOf = (recipe: Recipe) => Object.keys(blueprintTree(recipe).variables as object);
  const base = "{{ 20 }}";
  const a = { "!input": "input_a" };
  const b = { "!input": "input_b" };

  it("is written as the author had it", () => {
    const recipe = recipeWith({ base, b, sum: "{{ base + b }}", a });
    expect(recipe.variableOrder).toEqual({ variables: ["base", "b", "sum", "a"] });
    expect(orderOf(recipe)).toEqual(["base", "b", "sum", "a"]);
  });

  it("is not kept where HomeAce writes it like that anyway", () => {
    const recipe = recipeWith({ a, b, base });
    expect(recipe).not.toHaveProperty("variableOrder");
    expect(orderOf(recipe)).toEqual(["a", "b", "base"]);
  });

  it("keeps a recipe without it as before: ingredients first", () => {
    const { variableOrder, ...older } = recipeWith({ base, a });
    expect(variableOrder).toBeDefined();
    expect(orderOf(older)).toEqual(["a", "base"]);
  });

  it("puts a new ingredient first and a fixed value where the ingredient stood", () => {
    const recipe = recipeWith({ base, a, b });
    const fixed = fixIngredient(recipe, { key: "input_a", value: 5 });
    if (!fixed.isOk) throw new Error(fixed.problem);
    expect(orderOf(fixed.recipe)).toEqual(["base", "a", "b"]);

    const [first] = recipe.ingredients;
    if (!first) throw new Error("no ingredient");
    const added = { ...first, key: "fresh", bridges: [{ variable: "fresh" }] };
    const more = { ...recipe, ingredients: [...recipe.ingredients, added] };
    expect(orderOf(more)).toEqual(["fresh", "base", "a", "b"]);
  });
});
