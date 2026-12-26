import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";

import { inputRef } from "@/core/blueprints/import/tree";
import { blueprintTree, type Recipe } from "@/core/blueprints/recipe/recipe";
import { useOwnBlueprintStore } from "@/stores/ownBlueprintStore";
import type { ConfigPath } from "@/types/editor";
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
