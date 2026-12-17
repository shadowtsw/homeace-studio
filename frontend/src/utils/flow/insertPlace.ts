/** Where the line between two blocks stands, in the window's coordinates. */
export type InsertLine = { left: number; top: number; width: number };

/** The last part of a block's id: its index in its list. */
const INDEX = /^\d+$/;

/**
 * The blocks of one list among the children of its element (a choose option shows two), each with
 * its index in the list. `prefix` is the list's id on the page followed by a dot: a lane's steps
 * carry the place's key there (`slot:<key>:actions.`), and reading the plain id instead let every
 * drop land at the end (review 16.12., finding 8).
 */
function blocksOf(list: HTMLElement, prefix: string): { element: HTMLElement; index: number }[] {
  return [...list.children].flatMap((child) => {
    const id = child instanceof HTMLElement ? child.dataset.blockId : undefined;
    const rest = id?.startsWith(prefix) ? id.slice(prefix.length) : "";
    return INDEX.test(rest) ? [{ element: child as HTMLElement, index: Number(rest) }] : [];
  });
}

/**
 * The place under the pointer in a list of blocks (0.17.0, Fund 14): before the first block whose
 * middle is below it, else at the end (`count`); and the line that shows it.
 */
export function insertPlaceAt({
  list,
  prefix,
  count,
  y,
}: {
  list: HTMLElement;
  prefix: string;
  count: number;
  y: number;
}): { index: number; line: InsertLine } {
  const blocks = blocksOf(list, prefix);
  const box = list.getBoundingClientRect();
  const at = blocks.findIndex(({ element }) => {
    const own = element.getBoundingClientRect();
    return y < own.top + own.height / 2;
  });
  const index = at < 0 ? count : (blocks[at]?.index ?? count);

  let top = box.top + 2;
  const next = at < 0 ? null : blocks[at]?.element;
  const before = (at < 0 ? blocks.at(-1) : blocks[at - 1])?.element;
  if (next && before) {
    top = (before.getBoundingClientRect().bottom + next.getBoundingClientRect().top) / 2;
  } else if (next) top = next.getBoundingClientRect().top - 4;
  else if (before) top = before.getBoundingClientRect().bottom + 4;

  return {
    index,
    line: { left: box.left, top: Math.round(top - 1.5), width: Math.max(40, box.width) },
  };
}
