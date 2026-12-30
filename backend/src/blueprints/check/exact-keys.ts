import { isAlias, isScalar, Scalar, visit, type Document, type Pair } from "yaml";

import { GATE_PROBLEM, type GateProblem } from "../../core/blueprints/import/blueprintFormat";
import { lineOf } from "./text-line";

/**
 * Keys HA reads as something else than text (`0: 5`, `on: x`; 0.18, Fund 177). A template finds
 * `values[0]` only under the number, but a JSON tree holds text keys alone. So the reader hands out a
 * second tree in which such a key is marked, with its text from the file; the writer puts that text
 * back without quotes. Marks never leave the check's worker.
 */
const EXACT_KEY_MARK = "!key ";
const NULL_KEY = "null";
/** What a number, a boolean or null looks like in the file; anything else is not written unquoted. */
const EXACT_KEY_TEXT = /^[-+~.:\w]+$/;

/** The tree with marked keys, or the key that cannot be written the way it stands in the file. */
export type ExactTree = { isOk: true; tree: unknown } | { isOk: false; problem: GateProblem };

/** The key as the writer puts it into the file: a marked one plain; null for a text. */
export function exactKeyText(key: string): string | null {
  return key.startsWith(EXACT_KEY_MARK) ? key.slice(EXACT_KEY_MARK.length) : null;
}

/**
 * A key twice in one mapping, compared like the library's own `uniqueKeys` (same node, or scalars
 * with the same value), with a set per mapping instead of comparing every pair. `1` beside `"1"`
 * are two keys for HA and one in JSON: named apart (`keyNotText`).
 */
export function problemOfDuplicateKeys(doc: Document, text: string): GateProblem | null {
  let found: GateProblem | null = null;

  visit(doc, {
    Map(_key, map) {
      const seen = new Set<unknown>();
      const seenAsText = new Set<string>();
      for (const { key } of map.items) {
        // Aliases and collections as keys never equal another key here; the tag check refuses
        // collections, an alias stays what it was for the library
        if (!isScalar(key)) continue;
        const asText = keyAsText(key.value);
        const isTwice = seen.has(key.value);
        if (isTwice || (asText !== null && seenAsText.has(asText))) {
          const code = isTwice ? GATE_PROBLEM.duplicateKey : GATE_PROBLEM.keyNotText;
          found = { code, path: "", params: lineOf(text, key.range?.[0]) };
          return visit.BREAK;
        }
        seen.add(key.value);
        if (asText !== null) seenAsText.add(asText);
      }
      return undefined;
    },
  });
  return found;
}

/**
 * The tree with every key that is no text marked; null when all keys are texts. Changes the
 * document: read the plain tree first.
 *
 * @param options.toTree - Makes the tree of the document (`toJS` with the reader's limits).
 */
export function exactTreeOf({
  doc,
  text,
  toTree,
}: {
  doc: Document;
  text: string;
  toTree: () => unknown;
}): ExactTree | null {
  const pairs: Pair[] = [];
  let markedText: unknown = null;
  visit(doc, {
    Pair(_key, pair) {
      const value = keyValueOf(doc, pair);
      if (typeof value !== "string" && typeof value !== "symbol") pairs.push(pair);
      else if (typeof value === "string" && value.startsWith(EXACT_KEY_MARK)) markedText = pair.key;
    },
  });
  if (pairs.length === 0) return null;
  if (markedText !== null) return refused(text, markedText);

  for (const pair of pairs) {
    const source = keySourceOf(doc, pair);
    if (source === null) return refused(text, pair.key);
    pair.key = new Scalar(`${EXACT_KEY_MARK}${source}`);
  }
  return { isOk: true, tree: toTree() };
}

function refused(text: string, key: unknown): ExactTree {
  const position = isScalar(key) || isAlias(key) ? key.range?.[0] : undefined;
  const params = lineOf(text, position);
  return { isOk: false, problem: { code: GATE_PROBLEM.keyNotText, path: "", params } };
}

/** The scalar a key stands for: itself, or what its alias names. */
function keyNodeOf(doc: Document, { key }: Pair): unknown {
  return isAlias(key) ? key.resolve(doc) : key;
}

/** What a key reads as; a symbol is the library's own merge key (`<<`). */
function keyValueOf(doc: Document, pair: Pair): unknown {
  const node = keyNodeOf(doc, pair);
  return isScalar(node) ? node.value : null;
}

/** The text a key has in the file; null when it cannot be written like that again. */
function keySourceOf(doc: Document, pair: Pair): string | null {
  const node = keyNodeOf(doc, pair);
  if (!isScalar(node)) return pair.key === null ? NULL_KEY : null;
  // An alias elsewhere needs the key's own value
  if (node.anchor !== undefined && node === pair.key) return null;
  if (node.value === null) return NULL_KEY;
  const isPlainValue = typeof node.value === "number" || typeof node.value === "boolean";
  const source = node.source ?? "";
  return isPlainValue && EXACT_KEY_TEXT.test(source) ? source : null;
}

/** The key in a JSON tree; null for what never stands there (a merge key, `!input`). */
function keyAsText(value: unknown): string | null {
  if (value === null) return "";
  if (typeof value === "string") return value;
  return typeof value === "number" || typeof value === "boolean" ? String(value) : null;
}
