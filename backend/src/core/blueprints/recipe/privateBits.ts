// Copied from core/blueprints/recipe/privateBits.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { PRIVATE_IN, type PrivateBit, type PrivateWhere, type PrivateWords } from "./privateBit";
import { findInIngredient } from "./privateIngredients";
import { findingsInWords, type Finding } from "./privateText";
import { findingsInTree } from "./privateValues";
import type { Recipe } from "./recipe";

/**
 * "Bevor es rausgeht" (0.17, sharing an own blueprint): what in a blueprint belongs to one home and
 * should not leave it unseen. Fixed IDs of things, people and zones, the phone of a notification,
 * notify services and contacts (`privateContacts.ts`), webhook IDs, addresses, coordinates and text
 * that looks like a key. Lines, no verdict: the user
 * makes each one an ingredient or lets it go on purpose. `haveALook` answers another question (what
 * a blueprint from outside may do); this one looks at what goes out.
 */

export type PrivateBits = { bits: PrivateBit[]; hiddenCount: number };

/** More are counted, not listed; keys first, so none hides behind the others. */
export const MAX_PRIVATE_BITS = 100;
const MAX_VALUE_LENGTH = 120;
const WORDS: readonly PrivateWords[] = ["name", "description"];

/** Everything personal in an own blueprint, keys first, at most `MAX_PRIVATE_BITS`. */
export function privateBitsIn(recipe: Recipe): PrivateBits {
  const found = new Map<string, PrivateBit>();
  const add = (item: Finding, where: PrivateWhere) => {
    const value = item.value.slice(0, MAX_VALUE_LENGTH);
    const id = `${item.kind}|${whereKey(where)}|${value}`;
    if (!found.has(id)) found.set(id, { ...item, where, value, id });
  };
  const addWords = (text: string, where: PrivateWhere) => {
    for (const item of findingsInWords(text)) add(item, where);
  };

  findingsInTree({
    tree: recipe.flow,
    add: (item, path) => add(item, { in: PRIVATE_IN.flow, path }),
  });
  for (const ingredient of recipe.ingredients) {
    findInIngredient({ recipe, ingredient, add });
    for (const field of WORDS) {
      addWords(ingredient[field], { in: PRIVATE_IN.words, ingredient: ingredient.key, field });
    }
  }
  for (const section of recipe.sections) {
    for (const field of WORDS) {
      addWords(section[field], { in: PRIVATE_IN.section, section: section.key, field });
    }
  }
  for (const field of WORDS) {
    addWords(recipe[field], { in: PRIVATE_IN.words, ingredient: null, field });
  }
  addWords(recipe.author, { in: PRIVATE_IN.author });

  const all = [...found.values()].sort((a, b) => Number(b.isStrong) - Number(a.isStrong));
  return {
    bits: all.slice(0, MAX_PRIVATE_BITS),
    hiddenCount: Math.max(0, all.length - MAX_PRIVATE_BITS),
  };
}

function whereKey(where: PrivateWhere): string {
  switch (where.in) {
    case PRIVATE_IN.flow:
      return `flow:${where.path}`;
    case PRIVATE_IN.default:
      return `default:${where.ingredient}:${where.path}`;
    case PRIVATE_IN.option:
      return `option:${where.ingredient}`;
    case PRIVATE_IN.section:
      return `section:${where.section}:${where.field}`;
    case PRIVATE_IN.author:
      return PRIVATE_IN.author;
    default:
      return `words:${where.ingredient ?? ""}:${where.field}`;
  }
}
