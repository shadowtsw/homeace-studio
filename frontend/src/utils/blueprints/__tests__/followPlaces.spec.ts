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
