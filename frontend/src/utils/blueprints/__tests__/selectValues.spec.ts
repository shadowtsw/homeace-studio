import { describe, expect, it } from "vitest";

import type { Ingredient } from "@/core/blueprints/recipe/recipe";

import { chosenOptions, optionNames, otherChosen, pickedOption } from "../selectValues";

const options = ["mon", { value: "tue", label: "Tuesday" }, "wed"];
const choice = (more: Record<string, unknown> = {}, fallback?: unknown): Ingredient =>
  ({
    key: "days",
    name: "Days",
    description: "",
    selector: { kind: "select", options: { options, ...more } },
    field: "select",
    role: fallback === undefined ? "required" : "optional",
    section: null,
    ...(fallback === undefined ? {} : { default: fallback }),
  }) as Ingredient;
const several = (fallback?: unknown): Ingredient => choice({ multiple: true }, fallback);

describe("a choice of several (0.18, Fund 176)", () => {
  it("adds at the end and takes out, the rest as it is written", () => {
    const ingredient = several([]);
    const pick = (value: unknown, option: string) => pickedOption({ ingredient, value, option });

    expect(pick(undefined, "wed")).toEqual(["wed"]);
    expect(pick(["wed", "gone"], "mon")).toEqual(["wed", "gone", "mon"]);
    expect(pick(["wed", "gone", "mon"], "wed")).toEqual(["gone", "mon"]);
  });

  it("starts from the default, and stays empty when that ticks something", () => {
    const ingredient = several(["mon", "tue"]);

    expect(chosenOptions({ ingredient, value: undefined })).toEqual(["mon", "tue"]);
    expect(pickedOption({ ingredient, value: undefined, option: "wed" })).toEqual([
      "mon",
      "tue",
      "wed",
    ]);
    expect(pickedOption({ ingredient, value: ["mon"], option: "mon" })).toEqual([]);
    expect(chosenOptions({ ingredient, value: [] })).toEqual([]);
  });

  it("gives no value with the last tick gone and no default, like every other list", () => {
    expect(
      pickedOption({ ingredient: several([]), value: ["mon"], option: "mon" }),
    ).toBeUndefined();
    expect(pickedOption({ ingredient: several(), value: ["mon"], option: "mon" })).toBeUndefined();
  });

  it("reads a stored text as one tick and makes it a list with a click", () => {
    const ingredient = several(["tue"]);

    expect(chosenOptions({ ingredient, value: "mon" })).toEqual(["mon"]);
    expect(pickedOption({ ingredient, value: "mon", option: "wed" })).toEqual(["mon", "wed"]);
  });

  it("names what is ticked and what the blueprint does not offer", () => {
    const value = ["tue", "gone", 3];

    expect(optionNames({ ingredient: several([]), value })).toEqual(["Tuesday", "gone", "3"]);
    expect(otherChosen({ ingredient: several([]), value })).toEqual(["gone", 3]);
  });
});

describe("a choice of one", () => {
  it("replaces the option, and ticks nothing for a formula", () => {
    const ingredient = choice({}, "mon");

    expect(chosenOptions({ ingredient, value: undefined })).toEqual(["mon"]);
    expect(pickedOption({ ingredient, value: "mon", option: "tue" })).toBe("tue");
    expect(chosenOptions({ ingredient, value: "{{ states('sensor.day') }}" })).toEqual([]);
  });
});
