import { BadRequestException } from "@nestjs/common";

import { FIELD_KIND } from "../core/blueprints/import/blueprintFormat";
import { emptyRecipe, INGREDIENT_ROLE, type Recipe } from "../core/blueprints/recipe/recipe";
import { requirePlaceDescriptions } from "./descriptions";

/** A blueprint with places for own steps named like fields of a step. */
function recipeWithPlaces(keys: string[]): Recipe {
  return {
    ...emptyRecipe("automation"),
    ingredients: keys.map((key) => ({
      key,
      name: key,
      description: "",
      selector: { kind: "action", options: {} },
      field: FIELD_KIND.slot,
      role: INGREDIENT_ROLE.optional,
      default: [],
      section: null,
    })),
  };
}

function fieldsOf(run: () => void): unknown {
  try {
    run();
  } catch (error) {
    if (error instanceof BadRequestException) {
      return (error.getResponse() as { fields: unknown }).fields;
    }
    throw error;
  }
  return [];
}

describe("requirePlaceDescriptions (counter-review G12)", () => {
  const long = "x".repeat(101);

  it.each(["data", "target", "options", "variables"])(
    "checks the steps of a place named %j like any other",
    (key) => {
      const recipe = recipeWithPlaces([key, "also_do"]);
      const values = {
        [key]: [{ delay: 1, alias: long }],
        also_do: [{ delay: 2 }, { delay: 3, alias: "a\nb" }],
      };

      expect(fieldsOf(() => requirePlaceDescriptions({ recipe, values }))).toEqual([
        { field: `values.${key}.0.alias`, message: "MAX_LENGTH" },
        { field: "values.also_do.1.alias", message: "INVALID_VALUE" },
      ]);
    },
  );

  it("keeps one HA already had in a place named data", () => {
    const recipe = recipeWithPlaces(["data"]);
    const values = { data: [{ delay: 1, alias: long }] };

    expect(fieldsOf(() => requirePlaceDescriptions({ recipe, values, before: values }))).toEqual(
      [],
    );
  });
});
