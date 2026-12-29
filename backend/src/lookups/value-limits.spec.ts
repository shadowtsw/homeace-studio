import type { HaState } from "../ha/ha.types";
import { toEntityOptions } from "./entity-options";
import { valueLimitsOf } from "./value-limits";

/** Attributes as an integration may send them, typed or not. */
const sent = (attributes: Record<string, unknown>) => attributes as HaState["attributes"];
const limitsOf = (domain: string, attributes: Record<string, unknown>) =>
  valueLimitsOf({ domain, attributes: sent(attributes) });

describe("the bounds of a number entity", () => {
  it("takes min, max and step of number and input_number", () => {
    const attributes = { min: 5, max: 30, step: 0.5, mode: "auto" };

    expect(limitsOf("number", attributes)).toEqual({ min: 5, max: 30, step: 0.5 });
    expect(limitsOf("input_number", attributes)).toEqual({ min: 5, max: 30, step: 0.5 });
  });

  it("leaves out what is no finite number", () => {
    expect(limitsOf("number", { min: "5", max: Number.NaN, step: 1 })).toEqual({ step: 1 });
    expect(limitsOf("number", { min: null, max: Number.POSITIVE_INFINITY })).toBeNull();
  });

  it("says nothing for any other entity", () => {
    expect(limitsOf("sensor", { min: 5, max: 30 })).toBeNull();
    expect(limitsOf("climate", { min: 5, max: 30 })).toBeNull();
  });

  it("comes with the entity, and is left out where there is none", () => {
    const options = toEntityOptions({
      states: [
        {
          entity_id: "number.offset",
          state: "1",
          attributes: sent({ min: -5, max: 5, step: 0.1 }),
        },
        { entity_id: "sensor.plain", state: "1", attributes: sent({ min: 1, max: 2 }) },
      ],
      registry: [],
      devices: [],
      areas: [],
      labels: [],
      entityCategories: [],
    });

    expect(options.find((option) => option.entityId === "number.offset")?.limits).toEqual({
      min: -5,
      max: 5,
      step: 0.1,
    });
    expect(options.find((option) => option.entityId === "sensor.plain")).not.toHaveProperty(
      "limits",
    );
  });
});
