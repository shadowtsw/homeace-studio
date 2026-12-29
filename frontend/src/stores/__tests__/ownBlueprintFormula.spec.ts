import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";

import { inputRef } from "@/core/blueprints/import/tree";
import { blueprintTree, type Recipe } from "@/core/blueprints/recipe/recipe";
import { useOwnBlueprintStore } from "@/stores/ownBlueprintStore";
import type { ConfigPath } from "@/types/editor";
import type { FixedPlace } from "@/utils/blueprints/ownPlaces";
import { plainCopy } from "@/utils/plainCopy";

const FORMULA: ConfigPath = ["conditions", 0, "value_template"];

const recipe = (): Recipe => ({
  formatVersion: 1,
  domain: "automation",
  name: "Alarm",
  description: "",
  author: "",
  sourceUrl: "",
  minVersion: "",
  sections: [],
  ingredients: [
    {
      key: "lux",
      name: "Helligkeit",
      description: "",
      selector: { kind: "entity", options: {} },
      field: "thing",
      role: "required",
      section: null,
      bridges: [{ variable: "lux_from" }],
    },
    {
      key: "door",
      name: "Tür",
      description: "",
      selector: { kind: "entity", options: {} },
      field: "thing",
      role: "required",
      section: null,
    },
  ],
  flow: {
    triggers: [{ trigger: "state", entity_id: inputRef("door") }],
    conditions: [{ condition: "template", value_template: "{{ states(lux_from) | int < 30 }}" }],
    actions: [],
  },
});

/** A formula that reads an ingredient through a variable, changed in the formula window. */
describe("a formula of an own blueprint changed (0.17-Fund 72)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  const changed = (value: string) => {
    const own = useOwnBlueprintStore();
    const draft = own.draftFor({ domain: "automation", path: "homeace/alarm.yaml" }, recipe());
    const left = own.changeFlow(draft, { type: "set", path: FORMULA, value });
    return {
      draft,
      left: left.map((item) => item.name),
      tree: blueprintTree(plainCopy(draft.recipe)),
    };
  };

  it("keeps the ingredient and the variable HA reads it by", () => {
    const { tree, left } = changed("{{ states(lux_from) | int(0) < 50 }}");

    expect(left).toEqual([]);
    expect(tree.variables).toEqual({ lux_from: inputRef("lux") });
    expect(tree.conditions).toEqual([
      { condition: "template", value_template: "{{ states(lux_from) | int(0) < 50 }}" },
    ]);
  });

  it("names the ingredient that leaves with its last formula", () => {
    const { tree, left } = changed("{{ is_state('sun.sun', 'below_horizon') }}");

    expect(left).toEqual(["Helligkeit"]);
    expect(tree.variables).toBeUndefined();
  });

  it("gives an empty template step its formula", () => {
    const own = useOwnBlueprintStore();
    const empty = recipe();
    empty.flow.conditions = [{ condition: "template" }];
    const draft = own.draftFor({ domain: "automation", path: "homeace/alarm.yaml" }, empty);

    own.changeFlow(draft, { type: "set", path: FORMULA, value: "{{ true }}" });

    expect(draft.recipe.flow.conditions).toEqual([
      { condition: "template", value_template: "{{ true }}" },
    ]);
  });
});

/** A fixed value of an action switched to a formula and back (0.18). */
describe("a fixed value given as a formula and back", () => {
  beforeEach(() => setActivePinia(createPinia()));

  const LEVEL: ConfigPath = ["actions", 0, "data", "brightness_pct"];
  const PATH = LEVEL.join(".");
  const HELPER = "{{ states('input_number.level') | float }}";
  const place = { path: PATH, title: "Helligkeit" } as FixedPlace;

  const withLevel = (): Recipe => {
    const base = recipe();
    base.ingredients.push({
      key: "level",
      name: "Wie hell",
      description: "Beim Heimkommen",
      selector: { kind: "number", options: { min: 1, max: 100 } },
      field: "number",
      role: "optional",
      default: 40,
      section: null,
    });
    base.flow.actions = [{ action: "light.turn_on", data: { brightness_pct: inputRef("level") } }];
    return base;
  };
  const opened = (base: Recipe) => {
    const own = useOwnBlueprintStore();
    const draft = own.draftFor({ domain: "automation", path: "homeace/alarm.yaml" }, base);
    const set = (value: unknown) => own.changeFlow(draft, { type: "set", path: LEVEL, value });
    const valueNow = () =>
      (draft.recipe.flow.actions as { data: Record<string, unknown> }[])[0]?.data.brightness_pct;
    return { own, draft, set, valueNow };
  };

  it("„Optional“ afterwards brings back the ingredient with its name, kind and the new default", () => {
    const { own, draft, set, valueNow } = opened(withLevel());

    own.setMode(draft, { key: "level" }, "fixed");
    expect(valueNow()).toBe(40);
    set(HELPER);
    expect(valueNow()).toBe(HELPER);
    set(55);
    own.setMode(
      draft,
      { fixed: { ...place, selector: { kind: "text", options: {} } } },
      "optional",
    );

    expect(valueNow()).toEqual(inputRef("level"));
    expect(draft.recipe.ingredients.at(-1)).toMatchObject({
      key: "level",
      name: "Wie hell",
      description: "Beim Heimkommen",
      selector: { kind: "number", options: { min: 1, max: 100 } },
      default: 55,
    });
  });

  it("a formula fills the place of a required value that was left empty", () => {
    const base = withLevel();
    base.ingredients = base.ingredients.map((item) =>
      item.key === "level" ? { ...item, role: "required", default: undefined } : item,
    );
    const { own, draft, set } = opened(base);

    own.setMode(draft, { key: "level" }, "fixed");
    expect(draft.missing).toEqual([PATH]);
    set(HELPER);

    expect(draft.missing).toEqual([]);
  });
});
