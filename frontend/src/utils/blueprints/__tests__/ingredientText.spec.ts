import { describe, expect, it } from "vitest";

import { FIELD_KIND } from "@/core/blueprints/blueprintFormat";
import type { Ingredient } from "@/core/blueprints/recipe";
import de from "@/locales/de";

import { selectorWordKey } from "../ingredientText";

const ingredient = (kind: string, options: Record<string, unknown>): Ingredient =>
  ({
    key: "x",
    name: "X",
    field: FIELD_KIND.thing,
    selector: { kind, options },
  }) as unknown as Ingredient;

/** The German text behind a locale key, to see the key exists. */
function textOf(key: string): unknown {
  return key
    .split(".")
    .reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], de);
}

describe("selectorWordKey", () => {
  it("names a thing by domain and device class", () => {
    const key = selectorWordKey(
      ingredient("entity", { filter: [{ domain: "binary_sensor", device_class: "motion" }] }),
    );

    expect(key).toBe("blueprints.thing.binary_sensor.motion");
    expect(textOf(key)).toBe("ein Bewegungsmelder");
  });

  it("reads old blueprints that write the filter on the selector itself", () => {
    expect(selectorWordKey(ingredient("entity", { domain: "light" }))).toBe(
      "blueprints.thing.light.any",
    );
  });

  it("falls back to the domain for an unknown or mixed device class", () => {
    expect(
      selectorWordKey(ingredient("entity", { filter: { domain: "sensor", device_class: "pm25" } })),
    ).toBe("blueprints.thing.sensor.any");
    expect(
      selectorWordKey(
        ingredient("entity", {
          filter: { domain: "binary_sensor", device_class: ["door", "window"] },
        }),
      ),
    ).toBe("blueprints.thing.binary_sensor.any");
  });

  it("keeps the plain word for several domains, lists, unknown domains and no filter", () => {
    expect(selectorWordKey(ingredient("entity", { filter: { domain: ["light", "switch"] } }))).toBe(
      "blueprints.selector.entity",
    );
    expect(selectorWordKey(ingredient("entity", { domain: "light", multiple: true }))).toBe(
      "blueprints.selector.entity",
    );
    expect(selectorWordKey(ingredient("entity", { domain: "constructor" }))).toBe(
      "blueprints.selector.entity",
    );
    expect(selectorWordKey(ingredient("entity", {}))).toBe("blueprints.selector.entity");
    expect(selectorWordKey(ingredient("number", { min: 0 }))).toBe("blueprints.selector.number");
  });

  it("has a German text for every key it can give", () => {
    const thing = (de as { blueprints: { thing: Record<string, Record<string, unknown>> } })
      .blueprints.thing;
    for (const [domain, words] of Object.entries(thing)) {
      expect(typeof words.any).toBe("string");
      expect(selectorWordKey(ingredient("entity", { domain }))).toBe(
        `blueprints.thing.${domain}.any`,
      );
    }
  });
});
