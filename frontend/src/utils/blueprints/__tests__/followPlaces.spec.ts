import { describe, expect, it } from "vitest";

import { inputRef } from "@/core/blueprints/import/tree";
import { emptyRecipe, type Recipe } from "@/core/blueprints/recipe/recipe";
import { followPlaces } from "@/utils/blueprints/followPlaces";

const draft = () => ({
  recipe: {
    ...emptyRecipe("automation"),
    flow: { triggers: [], conditions: [], actions: [{ delay: 5 }, { data: { level: null } }] },
  } as Recipe,
  missing: ["actions.1.data.level"],
  was: { level: { name: "Level", paths: ["actions.1.data.level"] } },
});

const actionsOf = (recipe: Recipe) => recipe.flow.actions as unknown[];

describe("followPlaces (review 16.12., finding 2)", () => {
  it("moves the paths with their step and puts the values back", () => {
    const known = draft();

    const out = followPlaces(known, (recipe) => {
      actionsOf(recipe).reverse();
      return { recipe, out: "done" };
    });

    expect(out).toBe("done");
    expect(known.missing).toEqual(["actions.0.data.level"]);
    expect(known.was.level).toEqual({ name: "Level", paths: ["actions.0.data.level"] });
    expect(actionsOf(known.recipe)).toEqual([{ data: { level: null } }, { delay: 5 }]);
  });

  it("drops a path whose step left the flow; restore gives the value back in what left", () => {
    const known = draft();

    const out = followPlaces(known, (recipe, restore) => {
      const [gone] = actionsOf(recipe).splice(1, 1);
      return { recipe, out: restore(gone) };
    });

    expect(out).toEqual({ data: { level: null } });
    expect(known.missing).toEqual([]);
    expect(known.was.level?.paths).toEqual([]);
  });

  it("leaves the draft as it was when the change could not be made", () => {
    const known = draft();
    const before = JSON.stringify(known);

    expect(followPlaces(known, () => null)).toBeNull();
    expect(JSON.stringify(known)).toBe(before);
  });

  it("forgets a path the flow does not have", () => {
    const known = { ...draft(), missing: ["actions.7.data.level"] };

    followPlaces(known, (recipe) => ({ recipe, out: null }));

    expect(known.missing).toEqual([]);
    expect(JSON.stringify(known.recipe)).not.toContain("homeace-follow");
  });

  it("leaves a place an ingredient took meanwhile alone and forgets it as fixed", () => {
    const known = draft();
    (actionsOf(known.recipe)[1] as { data: object }).data = { level: inputRef("level") };

    followPlaces(known, (recipe) => {
      expect(JSON.stringify(recipe)).not.toContain("homeace-follow");
      return { recipe, out: null };
    });

    expect(known.missing).toEqual([]);
    expect(actionsOf(known.recipe)[1]).toEqual({ data: { level: inputRef("level") } });
  });
});

describe("a fixed value at `enabled` (0.17.0, review of Session 110, finding 4)", () => {
  const atEnabled = () => ({
    recipe: {
      ...emptyRecipe("automation"),
      flow: { triggers: [], conditions: [], actions: [{ delay: 5 }, { delay: 6, enabled: null }] },
    } as Recipe,
    missing: ["actions.1.enabled"],
    was: { party: { name: "Party", paths: ["actions.1.enabled"] } },
  });

  it("the change reads it as it is, and it stays missing on its step", () => {
    const known = atEnabled();

    followPlaces(known, (recipe) => {
      const [, step] = actionsOf(recipe) as Record<string, unknown>[];
      expect(step?.enabled).toBeNull();
      actionsOf(recipe).reverse();
      return { recipe, out: null };
    });

    expect(known.missing).toEqual(["actions.0.enabled"]);
    expect(known.was.party.paths).toEqual(["actions.0.enabled"]);
    expect(actionsOf(known.recipe)).toEqual([{ delay: 6, enabled: null }, { delay: 5 }]);
  });

  it("switched off by the change: filled, no longer missing, and no mark is left", () => {
    const known = atEnabled();

    const out = followPlaces(known, (recipe, restore) => {
      const step = actionsOf(recipe)[1] as Record<string, unknown>;
      step.enabled = false;
      return { recipe, out: restore(step) };
    });

    expect(out).toEqual({ delay: 6, enabled: false });
    expect(known.missing).toEqual([]);
    expect(actionsOf(known.recipe)).toEqual([{ delay: 5 }, { delay: 6, enabled: false }]);
  });
});

describe("followPlaces with the automation's places (counter-review G14)", () => {
  const withOrigins = () => ({
    recipe: {
      ...emptyRecipe("automation"),
      flow: {
        triggers: [],
        conditions: [],
        actions: [
          { delay: "00:00:05", enabled: false },
          { action: "notify.x", data: { message: "{{ states(lux) }}", title: null, level: 45 } },
        ],
      },
    } as Recipe,
    missing: [] as string[],
    was: {} as Record<string, { paths: string[] }>,
    origins: {
      "actions.0.delay": "actions.0.delay",
      "actions.1.action": "actions.1.action",
      "actions.1.data.level": "actions.1.data.level",
    } as Record<string, string>,
  });

  it("moves each place with its step; a copy of a step keeps the place of its original (owner 17.12.)", () => {
    const known = withOrigins();

    followPlaces(known, (recipe) => {
      const list = actionsOf(recipe);
      list.reverse();
      list.push(structuredClone(list[0]));
      return { recipe, out: null };
    });

    expect(known.origins).toEqual({
      "actions.0.action": "actions.1.action",
      "actions.0.data.level": "actions.1.data.level",
      "actions.1.delay": "actions.0.delay",
      "actions.2.action": "actions.1.action",
      "actions.2.data.level": "actions.1.data.level",
    });
    expect(JSON.stringify(known.recipe)).not.toContain("homeace-follow");
  });

  it("never puts a mark on a formula, on null or on `enabled`: the change reads them as they are", () => {
    const known = withOrigins();
    known.origins["actions.0.enabled"] = "actions.0.enabled";
    known.origins["actions.1.data.message"] = "actions.1.data.message";
    known.origins["actions.1.data.title"] = "actions.1.data.title";

    followPlaces(known, (recipe) => {
      const [first, second] = actionsOf(recipe) as Record<string, Record<string, unknown>>[];
      expect(first?.enabled).toBe(false);
      expect(second?.data).toMatchObject({ message: "{{ states(lux) }}", title: null });
      return { recipe, out: null };
    });

    expect(Object.keys(known.origins).sort()).toEqual([
      "actions.0.delay",
      "actions.1.action",
      "actions.1.data.level",
    ]);
  });

  it("a place inside a fixed value the draft knows rides on that value's mark", () => {
    const known = withOrigins();
    known.was = { level: { paths: ["actions.1.data"] } };

    followPlaces(known, (recipe) => {
      actionsOf(recipe).reverse();
      return { recipe, out: null };
    });

    expect(known.was.level?.paths).toEqual(["actions.0.data"]);
    expect(known.origins["actions.0.data.level"]).toBe("actions.1.data.level");
  });

  it("follows a step into the default of a place and back out", () => {
    const known = withOrigins();
    const slot = {
      key: "pause",
      name: "Pause",
      description: "",
      selector: { kind: "action", options: {} },
      field: "slot",
      role: "optional",
      section: null,
    } as Recipe["ingredients"][number];

    followPlaces(known, (recipe) => {
      const [step] = actionsOf(recipe).splice(0, 1, { sequence: inputRef("pause") });
      recipe.ingredients = [{ ...slot, default: [step] }];
      return { recipe, out: null };
    });
    expect(known.origins["@pause.0.delay"]).toBe("actions.0.delay");
    expect(known.recipe.ingredients[0]?.default).toEqual([{ delay: "00:00:05", enabled: false }]);

    followPlaces(known, (recipe) => {
      const back = recipe.ingredients[0]?.default as unknown[];
      actionsOf(recipe).splice(0, 1, ...back);
      recipe.ingredients = [];
      return { recipe, out: null };
    });
    expect(known.origins["actions.0.delay"]).toBe("actions.0.delay");
    expect(JSON.stringify(known.recipe)).not.toContain("homeace-follow");
  });

  it("an ingredient made fixed follows into the default and back, so it opens with its key (H1)", () => {
    const known = withOrigins();
    known.was = { wait: { paths: ["actions.0.delay"] } };
    const slot = {
      key: "pause",
      name: "Pause",
      description: "",
      selector: { kind: "action", options: {} },
      field: "slot",
      role: "optional",
      section: null,
    } as Recipe["ingredients"][number];

    followPlaces(known, (recipe) => {
      const [step] = actionsOf(recipe).splice(0, 1, { sequence: inputRef("pause") });
      recipe.ingredients = [{ ...slot, default: [step] }];
      return { recipe, out: null };
    });
    expect(known.was.wait?.paths).toEqual(["@pause.0.delay"]);

    followPlaces(known, (recipe) => {
      const back = recipe.ingredients[0]?.default as unknown[];
      actionsOf(recipe).splice(0, 1, ...back);
      recipe.ingredients = [];
      return { recipe, out: null };
    });
    expect(known.was.wait?.paths).toEqual(["actions.0.delay"]);
  });
});
