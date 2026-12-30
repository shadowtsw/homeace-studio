import { optionValues } from "@/core/blueprints/form/valueChecks";
import { isEmptyFor, isMultiple } from "@/core/blueprints/import/selectors";
import { isEmptyValue, isTemplate, own } from "@/core/blueprints/import/tree";
import type { Ingredient } from "@/core/blueprints/recipe/recipe";

import { selectOptions } from "./fillValues";

/**
 * The value of a choice (selector `select`) as ticks. HA stores one option as its text and several
 * (`multiple: true`) as a list in the order they were ticked; its own field reads a single text
 * there as one tick (`ha-selector-select.ts`), and so does this one.
 */
type ChoiceValue = { ingredient: Ingredient; value: unknown };

/** What is ticked: the value, else the default. A formula in its place ticks nothing. */
export function chosenOptions({ ingredient, value }: ChoiceValue): unknown[] {
  const current = isEmptyFor({ ...ingredient, value }) ? ingredient.default : value;
  if (Array.isArray(current)) return isMultiple(ingredient.selector) ? current : [];
  return isEmptyValue(current) || isTemplate(current) ? [] : [current];
}

/**
 * What is ticked although the blueprint does not offer it: a value typed by the user
 * (`custom_value: true`) or an option an earlier version had. It has its own row and stays.
 */
export function otherChosen(choice: ChoiceValue): unknown[] {
  const offered = new Set(optionValues(own(choice.ingredient.selector.options, "options")));
  return chosenOptions(choice).filter((item) => !offered.has(optionText(item)));
}

/**
 * The value after a click on an option. One of several is added at the end or taken out, the rest
 * stays as it is written. With the last one gone the list stays empty when the default ticks
 * something (`isNoneChosen`); else there is no value, as for every other list.
 *
 * @example pickedOption({ ingredient: days, value: ["mon"], option: "tue" }) // ["mon", "tue"]
 */
export function pickedOption({
  option,
  ...choice
}: ChoiceValue & {
  option: unknown;
}): unknown {
  const { ingredient } = choice;
  if (!isMultiple(ingredient.selector)) return option;

  const before = chosenOptions(choice);
  const next = hasOption(before, option)
    ? before.filter((item) => optionText(item) !== optionText(option))
    : [...before, option];
  return isEmptyFor({ ...ingredient, value: next }) ? undefined : next;
}

/** The names of what is ticked, in its order. */
export function optionNames(choice: ChoiceValue): string[] {
  const labels = new Map(
    selectOptions(choice.ingredient).map(({ value, label }) => [value, label]),
  );
  return chosenOptions(choice).map((item) => {
    const text = optionText(item);
    return labels.get(text) ?? text;
  });
}

/** Whether the list names the option: a stored 1 is the option "1", and both make one row. */
export function hasOption(list: readonly unknown[], option: unknown): boolean {
  return list.some((item) => optionText(item) === optionText(option));
}

/** An option as text; one that is none (a number an author wrote as a default) as it is written. */
export function optionText(option: unknown): string {
  return typeof option === "string" ? option : JSON.stringify(option);
}
