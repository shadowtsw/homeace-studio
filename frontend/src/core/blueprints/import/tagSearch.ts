// Copied from core/blueprints/import/tagSearch.ts by scripts/sync-core.mjs. Edit it there and run the script.
/**
 * The forward searches of `stripTags` (finding 13 v2/v3): each remembers its last answer, so the
 * scan over a text stays linear however many "<" it has.
 */

const isSpace = (character: string | undefined): boolean =>
  character !== undefined && /\s/.test(character);
const isAttributePart = (character: string | undefined): boolean =>
  character !== undefined && /[\w:.@-]/.test(character);

export type Search = {
  /** First place of `needle` at or after `from`, or -1. */
  find: (needle: string, from: number) => number;
  /** The end of the line `from` is in (its line break, or the text's end). */
  lineEnd: (from: number) => number;
  /** The first "=" at or after `from` that follows an attribute name (`src=`, ` href =`), or -1. */
  assignment: (from: number) => number;
  count: () => number;
};

/**
 * Searches that remember their last answer: the scan only moves forward, so each needle is looked
 * for at most once per place it is found, and once more when it is not there any more.
 */
export function createSearch(text: string): Search {
  const last = new Map<string, { from: number; at: number }>();
  let searches = 0;

  const find = (needle: string, from: number): number => {
    const known = last.get(needle);
    if (known && known.from <= from && (known.at === -1 || known.at >= from)) return known.at;
    searches += 1;
    const at = text.indexOf(needle, from);
    last.set(needle, { from, at });
    return at;
  };
  const lineEnd = (from: number): number => {
    const at = find("\n", from);
    return at === -1 ? text.length : at;
  };

  /** Whether the "=" at `at` follows an attribute name that starts after white space, "/" or a quote. */
  const isAssignment = (at: number): boolean => {
    let index = at - 1;
    while (text[index] === " " || text[index] === "\t") index -= 1;
    const nameEnd = index;
    while (index >= 0 && isAttributePart(text[index])) index -= 1;
    const before = text[index];
    return (
      index < nameEnd && (before === "/" || before === "'" || before === '"' || isSpace(before))
    );
  };
  let lastAssignment = { from: Number.POSITIVE_INFINITY, at: -1 };
  const assignment = (from: number): number => {
    const known = lastAssignment;
    if (known.from <= from && (known.at === -1 || known.at >= from)) return known.at;
    let at = find("=", from);
    while (at !== -1 && !isAssignment(at)) at = find("=", at + 1);
    lastAssignment = { from, at };
    return at;
  };

  return { find, lineEnd, assignment, count: () => searches };
}
