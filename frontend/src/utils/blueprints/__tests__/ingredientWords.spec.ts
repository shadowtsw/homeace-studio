import { describe, expect, it } from "vitest";

import { ingredientSource, joinedSource } from "../ingredientWords";

const allowed = [["climate"]];

describe("what an ingredient stands for", () => {
  it("says that a default is only one of the things it can be", () => {
    const ingredient = { default: "climate.a" };

    const source = ingredientSource({ value: undefined, ingredient, allowed });
    expect(source).toMatchObject({ entityIds: ["climate.a"], isDefault: true });
    // Its words and states stay those of the default
    expect(source.places).toEqual([]);

    const filled = ingredientSource({ value: "climate.b", ingredient, allowed });
    expect(filled.entityIds).toEqual(["climate.b"]);
    expect(filled.isDefault).toBeUndefined();
  });

  it("keeps that beside things that are named", () => {
    const of = { entityIds: ["homeace_input.a", "climate.c"] };
    const parts = [{ entityIds: ["climate.a"], isDefault: true }, { entityIds: ["climate.c"] }];

    expect(joinedSource({ of, parts }).isDefault).toBe(true);
    expect(joinedSource({ of, parts: parts.slice(1) }).isDefault).toBeUndefined();
  });
});
