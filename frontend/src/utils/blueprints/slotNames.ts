import type { Recipe } from "@/core/blueprints/recipe/recipe";
import { isRecord, valueAt, walk } from "@/core/blueprints/import/tree";
import { WAIT_BRANCH } from "@/core/flow/waitBranches";
import type { ConfigPath } from "@/types/editor";

/**
 * The name a new place for own steps gets (0.17-Fund 15, dummy versions 88/89): from the branch it
 * stands in, when its condition names a button press ("Taste 1 kurz" from `1_short_release`), else
 * "Eigene Schritte 1", "… 2". Only a proposal: it is changed like the name of any ingredient.
 */

/** Presses a remote names in its event types (IKEA SOMRIG and others through Zigbee2MQTT). */
const PRESSES = ["short_release", "long_press", "double_press"] as const;
export type Press = (typeof PRESSES)[number];

const PRESS_FIND =
  /(?:^|[^A-Za-z0-9])(\d{1,2})_(short_release|long_press|double_press)(?![A-Za-z0-9])/;

export type SlotNameWords = {
  button: (options: { number: string; press: Press }) => string;
  fallback: (number: number) => string;
  /** "Taste 1 kurz 2" when the name is taken. */
  numbered: (options: { name: string; number: number }) => string;
};

type Translate = (key: string, values?: Record<string, unknown>) => string;

/** The words of `slotNameFor` in the app's language. */
export function slotNameWords(t: Translate): SlotNameWords {
  return {
    button: ({ number, press }) =>
      t("blueprints.own.slot.name.button", {
        number,
        press: t(`blueprints.own.slot.name.press.${press}`),
      }),
    fallback: (number) => t("blueprints.own.slot.name.fallback", { number }),
    numbered: ({ name, number }) => t("blueprints.own.sameName.numbered", { name, number }),
  };
}

/**
 * The conditions a branch runs under: those of a Wenn (`if`) for its "Dann", those of a choose
 * option for its steps, what a wait is for its "Eingetreten"; none for "Sonst", the top level and
 * other lists.
 */
function conditionsOf(recipe: Recipe, listPath: ConfigPath): unknown {
  const last = listPath.at(-1);
  const owner = valueAt(recipe.flow, listPath.slice(0, -1).join("."));
  if (!isRecord(owner)) return undefined;
  if (last === "then") return owner.if;
  if (last === "sequence") return owner.conditions;
  if (last === WAIT_BRANCH.complete) return owner.wait_for_trigger;
  return undefined;
}

/** The press a branch's conditions name, the first one found. */
function pressIn(conditions: unknown): { number: string; press: Press } | null {
  let found: { number: string; press: Press } | null = null;
  walk(conditions, (value) => {
    if (found || typeof value !== "string") return found ? false : undefined;
    const match = PRESS_FIND.exec(value);
    if (match && PRESSES.includes(match[2] as Press)) {
      found = { number: match[1] ?? "", press: match[2] as Press };
    }
    return undefined;
  });
  return found;
}

export function slotNameFor({
  recipe,
  listPath,
  words,
}: {
  recipe: Recipe;
  /** The list the place goes into. */
  listPath: ConfigPath;
  words: SlotNameWords;
}): string {
  const taken = new Set(recipe.ingredients.map((item) => item.name));
  const press = pressIn(conditionsOf(recipe, listPath));
  if (press) {
    const name = words.button(press);
    if (!taken.has(name)) return name;
    let number = 2;
    while (taken.has(words.numbered({ name, number }))) number += 1;
    return words.numbered({ name, number });
  }
  let number = 1;
  while (taken.has(words.fallback(number))) number += 1;
  return words.fallback(number);
}
