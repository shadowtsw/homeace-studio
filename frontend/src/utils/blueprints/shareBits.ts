import {
  PRIVATE_IN,
  PRIVATE_KIND,
  type PrivateBit,
  type PrivateKind,
  type PrivateWords,
} from "@/core/blueprints/recipe/privateBit";
import type { Recipe } from "@/core/blueprints/recipe/recipe";
import type { DisplayBlock, DisplayFlow } from "@/types/editor";

import type { FixedPlace } from "./ownPlaces";

/** The icon of each kind of finding on the page "Blueprint teilen". */
export const PRIVATE_KIND_ICON: Record<PrivateKind, string> = {
  entity: "mdi-shape-outline",
  device: "mdi-devices",
  area: "mdi-texture-box",
  floor: "mdi-home-floor-1",
  label: "mdi-label-outline",
  person: "mdi-account-outline",
  zone: "mdi-map-marker-radius-outline",
  phone: "mdi-cellphone",
  notify: "mdi-message-badge-outline",
  contact: "mdi-card-account-mail-outline",
  webhook: "mdi-webhook",
  url: "mdi-link-variant",
  coordinates: "mdi-crosshairs-gps",
  secret: "mdi-key-alert-outline",
};

/**
 * Sharing an own blueprint (0.17): where a personal bit is changed. Each finding leads to the place
 * the recipe page already offers for it, so there is one place to change a blueprint (owner 11.12.,
 * question 3); the share page never writes the blueprint itself.
 */
export type ShareTarget =
  /** An ingredient's window: its default or its words ("Fest / Optional / Pflicht" inside). */
  | { kind: "ingredient"; key: string }
  /** A fixed value of the flow: its tile's window makes it an ingredient. */
  | { kind: "fixed"; path: string }
  /** Only the step: an action name or a formula is changed in the flow editor. */
  | { kind: "step"; blockId: string }
  /** The blueprint's own name or description: nothing to jump to yet. */
  | { kind: "none" };

export function shareTargetOf({
  bit,
  fixedPlaces,
  flow,
}: {
  bit: PrivateBit;
  fixedPlaces: readonly FixedPlace[];
  flow: DisplayFlow | null;
}): ShareTarget {
  const where = bit.where;
  if (where.in === PRIVATE_IN.section || where.in === PRIVATE_IN.author) return { kind: "none" };
  if (where.in !== PRIVATE_IN.flow) {
    return where.ingredient ? { kind: "ingredient", key: where.ingredient } : { kind: "none" };
  }
  if (!bit.isFormula) {
    const fixed = fixedPlaces.find(
      (place) => where.path === place.path || where.path.startsWith(`${place.path}.`),
    );
    if (fixed) return { kind: "fixed", path: fixed.path };
  }
  const blockId = flow ? blockAt(flow, where.path) : null;
  return blockId ? { kind: "step", blockId } : { kind: "none" };
}

/** `blueprints.share.where.*` */
type WhereKey =
  | "flow"
  | "formula"
  | "notify"
  | "default"
  | "option"
  | "author"
  | `${"blueprint" | "ingredient" | "section"}.${PrivateWords}`;

/** The words that say where a finding sits, with the name of the ingredient or section they need. */
export function whereWordsOf({ bit, recipe }: { bit: PrivateBit; recipe: Recipe | null }): {
  key: WhereKey;
  name: string;
} {
  const { where } = bit;
  if (where.in === PRIVATE_IN.author) return { key: "author", name: "" };
  if (where.in === PRIVATE_IN.section) {
    const name = nameIn({ items: recipe?.sections, key: where.section });
    return { key: `section.${where.field}`, name };
  }
  if (where.in === PRIVATE_IN.flow) return { key: flowWords(bit), name: "" };
  const ingredientName = (key: string) => nameIn({ items: recipe?.ingredients, key });
  if (where.in !== PRIVATE_IN.words) {
    return { key: where.in, name: ingredientName(where.ingredient) };
  }
  const { ingredient, field } = where;
  if (ingredient === null) return { key: `blueprint.${field}`, name: "" };

  return { key: `ingredient.${field}`, name: ingredientName(ingredient) };
}

function flowWords({ isFormula, kind }: PrivateBit): "flow" | "formula" | "notify" {
  if (isFormula) return "formula";
  return kind === PRIVATE_KIND.phone ? "notify" : "flow";
}

function nameIn({
  items = [],
  key,
}: {
  items?: readonly { key: string; name: string }[];
  key: string;
}): string {
  return items.find((item) => item.key === key)?.name || key;
}

/** The innermost step whose path holds this one (block IDs are paths: "actions.2.then.0"). */
export function blockAt(flow: DisplayFlow, path: string): string | null {
  let best: string | null = null;
  const visit = (block: DisplayBlock): void => {
    if (path === block.id || path.startsWith(`${block.id}.`)) {
      if (!best || block.id.length > best.length) best = block.id;
    }
    for (const branch of block.branches) branch.blocks.forEach(visit);
  };
  [...flow.triggers, ...flow.conditions, ...flow.actions].forEach(visit);
  return best;
}

/**
 * The lines (from 1) of the shared text a bit stands on, to frame them: every line that holds its
 * value as written (plain, or inside double quotes with escapes), not as part of a longer word.
 */
export function linesOf(text: string, value: string): number[] {
  if (value === "") return [];
  const escaped = JSON.stringify(value).slice(1, -1);
  const lines: number[] = [];
  text.split("\n").forEach((line, index) => {
    if (holds(line, value) || holds(line, escaped)) lines.push(index + 1);
  });
  return lines;
}

const WORD = /^[A-Za-z0-9_]$/;

/** The value stands in the line on its own: `sensor.x` is not in `sensor.xy`. */
function holds(line: string, value: string): boolean {
  for (let at = line.indexOf(value); at >= 0; at = line.indexOf(value, at + 1)) {
    const before = line[at - 1] ?? "";
    const after = line[at + value.length] ?? "";
    if (!WORD.test(before) && !WORD.test(after)) return true;
  }
  return false;
}
