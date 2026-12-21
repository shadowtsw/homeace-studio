import { valueAt } from "@/core/blueprints/import/tree";
import type { OwnDraft } from "@/stores/ownBlueprintStore";
import type { BlockChip, ConfigPath, DisplayBlock, DisplayFlow } from "@/types/editor";
import { editorForSelector } from "@/utils/flow/valueEditors";

type Waiting = Pick<OwnDraft, "missing" | "was" | "recipe">;

/**
 * A fixed value still missing that no chip of the flow asks for gets one on its step (0.17.3, the
 * rest of Session 114): blueprints written by hand put an ingredient where HomeAce never makes one,
 * a part of a duration (`delay: {minutes: !input x}`), a step written alone instead of in a list
 * (`sequence: {delay: !input x}`, the flow view shows no block for it), a value inside nested data
 * (`rgb_color: [!input r, 0, 0]`). Made fixed without a value, such a place locked saving with no
 * field; only "Verwerfen" helped. The chip writes exactly at the place, in the field of the
 * ingredient's kind, and like any asked one it has its tile under "Fest eingestellt".
 */
export function withMissingFields(flow: DisplayFlow, draft: Waiting): DisplayFlow {
  const blocks = allBlocks(flow).filter((block) => !block.slot);
  const asked = new Set(
    blocks.flatMap((block) => block.chips.flatMap((chip) => chipPath(chip) ?? [])),
  );
  const added = new Map<string, BlockChip[]>();
  for (const path of draft.missing) {
    const holder = asked.has(path) ? undefined : holderOf(blocks, path);
    if (holder) added.set(holder.id, [...(added.get(holder.id) ?? []), askingChip(draft, path)]);
  }
  if (added.size === 0) return flow;

  const visit = (block: DisplayBlock): DisplayBlock => ({
    ...block,
    chips: [...block.chips, ...(added.get(block.id) ?? [])],
    branches: block.branches.map((branch) => ({ ...branch, blocks: branch.blocks.map(visit) })),
  });
  return {
    ...flow,
    triggers: flow.triggers.map(visit),
    conditions: flow.conditions.map(visit),
    actions: flow.actions.map(visit),
  };
}

function allBlocks(flow: DisplayFlow): DisplayBlock[] {
  const all: DisplayBlock[] = [];
  const visit = (block: DisplayBlock): void => {
    all.push(block);
    for (const branch of block.branches) branch.blocks.forEach(visit);
  };
  [...flow.triggers, ...flow.conditions, ...flow.actions].forEach(visit);
  return all;
}

const chipPath = (chip: BlockChip): string | null => chip.edit?.path.join(".") ?? null;

/**
 * The innermost block the place stands in; a whole list written as one step has no block of that
 * path, so the first block of its list holds the chip (it still writes at the place itself).
 */
function holderOf(blocks: DisplayBlock[], path: string): DisplayBlock | undefined {
  const inside = blocks.filter((block) => path.startsWith(`${block.id}.`));
  const innermost = inside.sort((a, b) => b.id.length - a.id.length)[0];
  const list = path.split(".")[0];
  return innermost ?? blocks.find((block) => block.id.split(".")[0] === list);
}

/** The field of the ingredient that stood there, as a field that is not set yet. */
function askingChip(draft: Waiting, path: string): BlockChip {
  const ingredient = Object.values(draft.was).find((item) => item.paths.includes(path))?.ingredient;
  const title = ingredient?.name ?? path.split(".").at(-1) ?? path;
  const selector = ingredient ? { [ingredient.selector.kind]: ingredient.selector.options } : null;
  const editor = editorForSelector({ selector, value: undefined });
  const edit = editor && {
    path: configPath(draft.recipe.flow, path),
    title,
    editor,
    value: null,
    isRemovable: false,
    isAsked: true,
  };
  return { kind: "value", text: title, isMissing: true, ...(edit ? { edit } : {}) };
}

/** A dotted path as the flow editor writes it: numbers where the flow has a list. */
function configPath(tree: unknown, dotted: string): ConfigPath {
  const path: ConfigPath = [];
  let node: unknown = tree;
  for (const part of dotted.split(".")) {
    const step = Array.isArray(node) ? Number(part) : part;
    path.push(step);
    node = valueAt(node, part);
  }
  return path;
}
