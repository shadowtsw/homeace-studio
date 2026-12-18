import type {
  AddTarget,
  BlockSection,
  DisplayBlock,
  DisplayBranch,
  DisplayFlow,
} from "@/types/editor";

/**
 * A list of a flow that takes a dropped entity: a whole section ("Dann"), a branch inside it ("dann" /
 * "sonst" of a Wenn block, the actions of a choose option), or a list of another kind in there (the
 * conditions of a Wenn block, the triggers a wait is for).
 */
export type DropTarget = AddTarget & {
  /** Stable within one flow; also the element's `data-drop-key`. */
  key: string;
  /** The section it lives in; what it takes (`section`) may be of another kind. */
  root: BlockSection;
  /** Null for the section itself; `context` says which branch (its condition, else the block). */
  branch: { label: string; context: string } | null;
  depth: number;
  /** How many blocks the list has now: the new one gets this index. */
  count: number;
};

export const dropKey = (target: AddTarget): string =>
  `${target.section}:${target.listPath.join(".")}`;

/** Holds conditions: the "Wenn" of a Wenn block, or an option of "Auswählen" (with its actions). */
const hasConditions = (branch: DisplayBranch): boolean =>
  branch.add.some((target) => target.section === "condition");

/**
 * What a branch belongs to: its condition ("Lawn moisture unter 20"), so "Dann" of a Wenn block
 * cannot be taken for the section "Dann". An option has its own, the branches of a Wenn share one.
 * Without a condition, the block's title.
 */
function contextOf({ block, branch }: { block: DisplayBlock; branch: DisplayBranch }): string {
  // The list of a Wenn block holds conditions only; an option has its actions in it, too
  const shared = block.branches.find((item) => hasConditions(item) && item.add.length === 1);
  const source = hasConditions(branch) ? branch : shared;
  const conditions = (source?.blocks ?? []).filter((item) => item.section === "condition");
  const sentences = conditions.map((item) =>
    item.chips
      .filter((chip) => !chip.isMissing)
      .map((chip) => (chip.label ? `${chip.label} ${chip.text}` : chip.text))
      .join(" "),
  );
  const summary = sentences.filter(Boolean).join(" · ");

  return summary || block.title;
}

/** A choose option shows two lists in one branch: its conditions and its actions. */
function isInList({ block, target }: { block: DisplayBlock; target: AddTarget }): boolean {
  return block.position.listPath.join(".") === target.listPath.join(".");
}

/** The blocks of one list of a branch: an option shows its conditions and its actions apart. */
export function blocksInList({
  branch,
  target,
}: {
  branch: DisplayBranch;
  target: AddTarget;
}): DisplayBlock[] {
  return branch.blocks.filter((block) => isInList({ block, target }));
}

function nestedTargets({
  blocks,
  root,
  depth,
}: {
  blocks: DisplayBlock[];
  root: BlockSection;
  depth: number;
}): DropTarget[] {
  return blocks.flatMap((block) =>
    block.branches.flatMap((branch) => [
      ...branch.add.map((target) => ({
        ...target,
        key: dropKey(target),
        root,
        // A group ("Eine davon") has no label of its own; a list of an option says which one
        branch: {
          label: target.label
            ? `${branch.label || block.title} · ${target.label}`
            : branch.label || block.title,
          context: contextOf({ block, branch }),
        },
        depth,
        count: blocksInList({ branch, target }).length,
      })),
      ...nestedTargets({ blocks: branch.blocks, root, depth: depth + 1 }),
    ]),
  );
}

/** Every list of a flow an entity can be dropped into, sections first, branches in order. */
export function dropTargets(flow: DisplayFlow): DropTarget[] {
  const sections: [BlockSection, DisplayBlock[], AddTarget][] = [
    ["trigger", flow.triggers, flow.add.triggers],
    ["condition", flow.conditions, flow.add.conditions],
    ["action", flow.actions, flow.add.actions],
  ];

  // A script has only its sequence, which stands in for all three
  const own = sections.filter(([root, , add]) => add.section === root);

  return own.flatMap(([root, blocks, add]) => [
    { ...add, key: dropKey(add), root, branch: null, depth: 0, count: blocks.length },
    ...nestedTargets({ blocks, root, depth: 1 }),
  ]);
}

export type BranchesOfOptions = {
  targets: readonly DropTarget[];
  root: BlockSection;
};

/**
 * The branches of a section's own kind; when there are some, a drop on the section asks where
 * exactly.
 */
export function branchesOf({ targets, root }: BranchesOfOptions): DropTarget[] {
  return targets.filter(
    (target) => target.root === root && target.section === root && target.depth > 0,
  );
}

/** Lists of another kind inside a section: the conditions of a Wenn block in "Dann". */
export function listsInside({ targets, root }: BranchesOfOptions): DropTarget[] {
  return targets.filter((target) => target.root === root && target.section !== root);
}

/** The config id the next block of a list gets, e.g. "actions.0.then.2". */
export function nextBlockId(target: DropTarget): string {
  return [...target.listPath, target.count].join(".");
}
