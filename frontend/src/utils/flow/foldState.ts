import type { BlockChip, ConfigPath, DisplayBlock, FlowChange } from "@/types/editor";

import { isRecord } from "@/core/blueprints/import/tree";

import { parsePath } from "./configPath";
import { blockPath, isSamePlace, landingOf } from "./moveBlock";

/**
 * Folding blocks with branches (0.17.0, Fund 16): which blocks are folded is kept per entry by the
 * block's place in the config ("actions.2", "actions.2.then.0"). These helpers keep that state in
 * step with the user's own changes and say what a folded block shows in its one line.
 */

/** A block can be folded when it has branches (Wenn / Dann, Auswahl, Wiederholen, Parallel …). */
export function isFoldable(block: DisplayBlock): boolean {
  return block.branches.length > 0;
}

const pathText = (path: ConfigPath): string => path.join(".");

/** The id with `listPath.<from>` at its start replaced by `listPath.<to>`; null when not below it. */
function shifted({
  id,
  listPath,
  from,
  to,
}: {
  id: string;
  listPath: ConfigPath;
  from: number;
  to: number;
}): string | null {
  const own = `${pathText([...listPath, from])}`;
  if (id !== own && !id.startsWith(`${own}.`)) return null;

  return `${pathText([...listPath, to])}${id.slice(own.length)}`;
}

/** The index right below `listPath` an id sits at; null when it is not inside that list. */
function indexIn({ id, listPath }: { id: string; listPath: ConfigPath }): number | null {
  const parts = parsePath(id);
  if (parts.length <= listPath.length) return null;
  const isInside = listPath.every((part, index) => String(parts[index]) === String(part));
  if (!isInside) return null;
  const index = parts[listPath.length];

  return typeof index === "number" ? index : null;
}

/** Moves every id inside the list whose index changes; the rest stays. */
function remapList({
  ids,
  listPath,
  newIndex,
}: {
  ids: ReadonlySet<string>;
  listPath: ConfigPath;
  /** The new index of an item, null when it is gone. */
  newIndex: (index: number) => number | null;
}): Set<string> {
  const next = new Set<string>();
  for (const id of ids) {
    const index = indexIn({ id, listPath });
    if (index === null) {
      next.add(id);
      continue;
    }
    const to = newIndex(index);
    if (to === null) continue;
    const moved = shifted({ id, listPath, from: index, to });
    if (moved !== null) next.add(moved);
  }
  return next;
}

/**
 * The folded blocks after one change of the user, so a folded block stays folded where it goes:
 * moved up or down, a block above it removed, a duplicate of it folded too. Other changes keep
 * every place. A new kind of change that moves blocks between lists needs its own case here.
 *
 * @example
 * remapFolded({ ids: new Set(["actions.1"]), change: { type: "move", listPath: ["actions"], from: 1, to: 0 } })
 * // → Set { "actions.0" }
 */
export function remapFolded({
  ids,
  change,
}: {
  ids: ReadonlySet<string>;
  change: FlowChange;
}): Set<string> {
  switch (change.type) {
    case "move": {
      const { from, to } = change;
      return remapList({
        ids,
        listPath: change.listPath,
        newIndex: (index) => {
          if (index === from) return to;
          if (from < to && index > from && index <= to) return index - 1;
          if (to < from && index >= to && index < from) return index + 1;
          return index;
        },
      });
    }
    case "remove":
      return remapList({
        ids,
        listPath: change.listPath,
        newIndex: (index) => {
          if (index === change.index) return null;
          return index > change.index ? index - 1 : index;
        },
      });
    case "duplicate": {
      const next = remapList({
        ids,
        listPath: change.listPath,
        newIndex: (index) => (index > change.index ? index + 1 : index),
      });
      // The copy right below folds like its original
      for (const id of ids) {
        const copy = shifted({
          id,
          listPath: change.listPath,
          from: change.index,
          to: change.index + 1,
        });
        if (copy !== null) next.add(copy);
      }
      return next;
    }
    case "moveTo":
      return remapMovedTo({ ids, change });
    default:
      return new Set(ids);
  }
}

/**
 * Moving a block into another list (Fund 14): the block and what is folded inside it go along,
 * the blocks below its old place move up, those below its new place move down.
 */
function remapMovedTo({
  ids,
  change,
}: {
  ids: ReadonlySet<string>;
  change: Extract<FlowChange, { type: "moveTo" }>;
}): Set<string> {
  const landing = landingOf(change);
  if (!landing || isSamePlace(change)) return new Set(ids);
  const own = pathText(blockPath(change.from));
  const isMoved = (id: string): boolean => id === own || id.startsWith(`${own}.`);

  const rest = new Set([...ids].filter((id) => !isMoved(id)));
  const gone = remapList({
    ids: rest,
    listPath: change.from.listPath,
    newIndex: (index) => (index > change.from.index ? index - 1 : index),
  });
  const next = remapList({
    ids: gone,
    listPath: landing.listPath,
    newIndex: (index) => (index >= landing.index ? index + 1 : index),
  });
  const there = pathText(blockPath(landing));
  for (const id of ids) if (isMoved(id)) next.add(`${there}${id.slice(own.length)}`);
  return next;
}

/** The list a change puts a block into, so the blocks around it open; null for other changes. */
export function landingListOf(change: FlowChange): ConfigPath | null {
  if (change.type === "insert") return change.listPath;
  if (change.type === "moveTo") return landingOf(change)?.listPath ?? null;
  return null;
}

/** Every block inside a block's branches, at any depth, in the order they are shown. */
function blocksInside(block: DisplayBlock): DisplayBlock[] {
  return block.branches.flatMap((branch) =>
    branch.blocks.flatMap((child) => [child, ...blocksInside(child)]),
  );
}

/** A block in a few words: its description, else its title with its chips. */
export function shortText(block: DisplayBlock): string {
  if (block.description) return block.description;
  const chips = block.chips.map((chip) => (chip.label ? `${chip.label} ${chip.text}` : chip.text));

  return [block.title, ...chips].join(" ");
}

/**
 * What a folded block says in its one line (dummy 88): the condition in short where conditions
 * lead to actions (Wenn / Dann, Auswahl, Wiederholen bis …), the first step, and how many more
 * blocks are folded away. Without actions (a list of triggers, Und / Oder) the first block counts
 * as the first step.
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
  const raw = isRecord(condition.raw) ? condition.raw : {};
  const words = rest.map((chip) => {
    const isAttribute = chip.edit?.path.at(-1) === "attribute";
    if (isAttribute) return chip.text;
    return chip.label ? `${chip.label} ${chip.text}` : chip.text;
  });
  const isAttributeState = raw.condition === "state" && raw.attribute !== undefined;

  return (isAttributeState ? words : [condition.title, ...words]).join(" ");
}

export function foldSummary(
  block: DisplayBlock,
  triggerThings: ReadonlySet<string> = new Set(),
): FoldSummary {
  const inside = blocksInside(block);
  const firstBranch = block.branches[0]?.blocks ?? [];
  const firstAction = inside.find((child) => child.section === "action");
  const condition = firstAction
    ? (firstBranch.find((child) => child.section === "condition") ?? null)
    : null;
  const first = firstAction ?? inside[0] ?? null;
  const named = (condition ? 1 : 0) + (first ? 1 : 0);

  return {
    condition: condition ? conditionText(condition, triggerThings) : null,
    first: first ? shortText(first) : null,
    more: Math.max(0, inside.length - named),
  };
}

/** What a folded block keeps visible at its head: a value missing or an entity gone inside. */
export type FoldMarks = { hasMissing: boolean; hasGone: boolean };

export function foldMarks(block: DisplayBlock): FoldMarks {
  const chips: BlockChip[] = blocksInside(block).flatMap((child) => child.chips);

  return {
    hasMissing: chips.some((chip) => chip.isMissing),
    hasGone: chips.some((chip) => chip.isGone),
  };
}

/**
 * The folded blocks a shown run reaches into ("Im Ablauf zeigen"): those with a block inside that
 * the run touched, so what ran is in sight.
 */
export function foldedReachedBy({
  blocks,
  folded,
  ran,
}: {
  blocks: DisplayBlock[];
  folded: ReadonlySet<string>;
  ran: (id: string) => boolean;
}): string[] {
  const reached: string[] = [];
  const visit = (block: DisplayBlock): void => {
    if (folded.has(block.id) && blocksInside(block).some((child) => ran(child.id))) {
      reached.push(block.id);
    }
    for (const branch of block.branches) branch.blocks.forEach(visit);
  };
  blocks.forEach(visit);

  return reached;
}

/** The blocks around a place, from the outside in ("actions.2", "actions.2.then.0" …). */
export function blocksAround({ blocks, id }: { blocks: DisplayBlock[]; id: string }): string[] {
  const way: string[] = [];
  const visit = (block: DisplayBlock): boolean => {
    if (block.id === id) return true;
    for (const branch of block.branches) {
      if (branch.blocks.some(visit)) {
        way.unshift(block.id);
        return true;
      }
    }
    return false;
  };
  blocks.some(visit);

  return way;
}
