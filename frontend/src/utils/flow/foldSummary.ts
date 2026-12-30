import type { BlockChip, DisplayBlock } from "@/types/editor";

import { blocksInside } from "./foldState";
import { fieldsOf } from "./toDisplayFlow/optionsPlace";

/** A block in a few words: its description, else its title with its chips. */
export function shortText(block: DisplayBlock): string {
  if (block.description) return block.description;
  const chips = block.chips.map((chip) => (chip.label ? `${chip.label} ${chip.text}` : chip.text));

  return [block.title, ...chips].join(" ");
}

/**
 * What a folded block says in its one line (dummy 88): the condition in short where conditions
 * lead to actions (Wenn / Dann, Auswahl, Wiederholen bis …), the first step, and how many more
 * blocks are folded away. Without actions (a list of triggers, Und / Oder), and in "Warten bis"
 * (what it waits for), the first block counts as the first step; a wait for a template names that.
 */
export type FoldSummary = {
  /** The first condition, where it decides about actions; null for others. */
  condition: string | null;
  /** The first step; null when the branches are empty. */
  first: string | null;
  /** Blocks inside besides the two named, at any depth. */
  more: number;
};

/** The names of the entities the triggers of a flow watch (Fund 23). */
export function triggerThingsOf(triggers: readonly DisplayBlock[]): Set<string> {
  const names = new Set<string>();
  const visit = (block: DisplayBlock): void => {
    for (const chip of block.chips) {
      if (chip.kind !== "entity") continue;
      names.add(chip.text);
      chip.items?.forEach((item) => names.add(item));
    }
    block.branches.forEach((branch) => branch.blocks.forEach(visit));
  };
  triggers.forEach(visit);

  return names;
}

/** An entity chip that names only things the triggers watch already. */
function isWatched(chip: BlockChip, watched: ReadonlySet<string>): boolean {
  if (chip.kind !== "entity") return false;
  const names = chip.items && chip.items.length > 0 ? chip.items : [chip.text];

  return names.every((name) => watched.has(name));
}

/**
 * A condition in a few words for the folded line (Fund 23, owner 14.12.): its own description if it
 * has one; else without the entity the triggers watch anyway ("Ereignistyp ist 1_short_release"
 * instead of "Zustand ist <entity> Attribut Ereignistyp ist 1_short_release"). A state of an
 * attribute then needs neither the title nor the word "Attribut"; any other condition keeps its
 * title and says only what is left of its chips.
 */
function conditionText(condition: DisplayBlock, watched: ReadonlySet<string>): string {
  if (condition.description) return condition.description;
  if (watched.size === 0 || !condition.chips.some((chip) => isWatched(chip, watched))) {
    return shortText(condition);
  }
  const rest = condition.chips.filter((chip) => !isWatched(chip, watched));
  const raw = fieldsOf(condition.raw);
  const words = rest.map((chip) => {
    const isAttribute = chip.edit?.path.at(-1) === "attribute";
    if (isAttribute) return chip.text;
    return chip.label ? `${chip.label} ${chip.text}` : chip.text;
  });
  const isAttributeState = raw.condition === "state" && raw.attribute !== undefined;

  return (isAttributeState ? words : [condition.title, ...words]).join(" ");
}

/** The template a "Warten bis" waits for, as its chip says it; null at any other block. */
function waitTemplateText(block: DisplayBlock): string | null {
  const chip = block.chips.find((item) => item.edit?.path.at(-1) === "wait_template");

  return chip?.text ?? null;
}

export function foldSummary(
  block: DisplayBlock,
  triggerThings: ReadonlySet<string> = new Set(),
): FoldSummary {
  const inside = blocksInside(block);
  const waitsFor = waitTemplateText(block);
  if (waitsFor !== null) return { condition: null, first: waitsFor, more: inside.length };

  const firstBranch = block.branches[0]?.blocks ?? [];
  const isWait = firstBranch[0]?.section === "trigger";
  const firstAction = isWait ? undefined : inside.find((child) => child.section === "action");
  const condition =
    (firstAction && firstBranch.find((child) => child.section === "condition")) ?? null;
  const first = firstAction ?? inside[0] ?? null;
  const named = (condition ? 1 : 0) + (first ? 1 : 0);

  return {
    condition: condition ? conditionText(condition, triggerThings) : null,
    first: first ? shortText(first) : null,
    more: Math.max(0, inside.length - named),
  };
}
