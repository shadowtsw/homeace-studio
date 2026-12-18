import { describe, expect, it } from "vitest";

import { FIELD_KIND } from "@/core/blueprints/import/blueprintFormat";
import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";

import type { FlowTexts } from "@/utils/flow/toDisplayFlow";

import { selectorWordKey, thingListKey, valueText } from "../ingredientText";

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

  it("names a list by the domain its things share, else as entities (R36-9: two lamps)", () => {
    const lamps = selectorWordKey(
      ingredient("entity", { filter: [{ domain: "light" }], multiple: true }),
    );
    expect(lamps).toBe("blueprints.things.light");
    expect(textOf(lamps)).toBe("Lampen");
    // A list of motion sensors: the domain's word, the device class has no plural of its own
    expect(
      selectorWordKey(
        ingredient("entity", {
          filter: [{ domain: "binary_sensor", device_class: "motion" }],
          multiple: true,
        }),
      ),
    ).toBe("blueprints.things.binary_sensor");
    expect(
      selectorWordKey(
        ingredient("entity", { filter: { domain: ["light", "switch"] }, multiple: true }),
      ),
    ).toBe("blueprints.things.entity");
    expect(selectorWordKey(ingredient("entity", { multiple: true }))).toBe(
      "blueprints.things.entity",
    );
  });

  it("names several devices, areas, floors or labels in the plural (Session 108, finding 9)", () => {
    const several = (kind: string) => textOf(selectorWordKey(ingredient(kind, { multiple: true })));

    expect(["device", "area", "floor", "label"].map(several)).toEqual([
      "Geräte",
      "Bereiche",
      "Stockwerke",
      "Labels",
    ]);
    expect(textOf(selectorWordKey(ingredient("device", {})))).toBe("ein Gerät");
    expect(textOf(selectorWordKey(ingredient("target", {})))).toBe(
      "Entitäten, Geräte oder Bereiche",
    );
    // A domain without a word of its own is no kind to name
    expect(selectorWordKey(ingredient("entity", { domain: "constructor", multiple: true }))).toBe(
      "blueprints.things.entity",
    );
  });

  it("keeps the plain word for several domains, unknown domains and no filter", () => {
    expect(selectorWordKey(ingredient("entity", { filter: { domain: ["light", "switch"] } }))).toBe(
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
      // Several of them: the word without and with a number
      const list = selectorWordKey(ingredient("entity", { domain, multiple: true }));
      expect(list).toBe(`blueprints.things.${domain}`);
      expect(typeof textOf(list)).toBe("string");
      expect(textOf(thingListKey({ domain, isCounted: true }))).toMatch(/\{count\}/);
    }
  });
});

describe("valueText", () => {
  it("shows an empty object like an empty field: nothing", () => {
    const yaml = { ...ingredient("object", {}), field: FIELD_KIND.yaml } as Ingredient;
    const shown = (value: unknown) =>
      valueText({ ingredient: yaml, value, entityNames: {}, texts: {} as FlowTexts });

    expect(shown({})).toBe("");
    expect(shown({})).toBe(shown(undefined));
  });

  it("counts a formula as text as a step of its place (Session 110, finding 1)", () => {
    const place = { ...ingredient("condition", {}), field: FIELD_KIND.slot } as Ingredient;
    const shown = (value: unknown) =>
      valueText({
        ingredient: place,
        value,
        entityNames: {},
        texts: {} as FlowTexts,
        ownSteps: (count) => `${count} Schritte`,
      });

    expect(shown([{ condition: "state" }, "{{ a }}"])).toBe("2 Schritte");
    expect(shown("{{ a }}")).toBe("1 Schritte");
  });
});
