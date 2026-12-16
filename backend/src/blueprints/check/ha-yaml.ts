import {
  isAlias,
  isCollection,
  isScalar,
  parseDocument,
  Scalar,
  visit,
  type Document,
  type ScalarTag,
  type Tags,
} from "yaml";

import {
  GATE_PROBLEM,
  INPUT_TAG,
  MAX_LINES,
  MAX_TREE_NODES,
  type GateProblem,
} from "../../core/blueprints/import/blueprintFormat";
import { HA_UNSAFE_TEXT } from "../../core/blueprints/recipe/yamlWriter";

/**
 * Reads a blueprint's YAML the way HA reads it (PyYAML, YAML 1.1 rules) and nothing more. Only
 * `!input` is taken as a tag; it becomes `{ "!input": "name" }` (see core `blueprintFormat.ts`). Any
 * other tag, a `%TAG` directive, a key twice in one mapping or too many anchors and aliases refuse
 * the file. Runs inside the blueprint check's worker (see `blueprint-check.worker.ts`), never on the
 * main thread: the time and memory limits are set there.
 */

export type HaYamlResult = { isOk: true; tree: unknown } | { isOk: false; problem: GateProblem };

/**
 * How many aliases may be written out, weighted by what they contain (the yaml library's
 * `maxAliasCount`, its default). Of 626 community blueprints the most demanding needs 3; a "billion
 * laughs" file needs millions. Memory limit and the gate's value count stand behind it.
 */
export const MAX_ALIAS_COUNT = 100;

/**
 * Where a node may start, counted roughly before parsing: colons, commas and brackets, and a dash
 * that starts a list item. An upper bound for real blueprints (the largest has 17 823 marks for
 * 11 442 nodes); a long list or a flow of empty brackets is refused before the slow parsing.
 */
const NODE_MARK = /[:,[{]|^[ \t]*-(?=[ \t\r\n]|$)/gm;

/**
 * Anchors (`&name`) and aliases (`*name`) a text may hold, counted roughly before parsing: the sign
 * where a node starts (line start, after a space, a bracket or a comma), followed by a name. Text
 * like `*bold*` in a description counts too; real blueprints stay far below.
 */
export const MAX_ANCHORS_AND_ALIASES = 1000;
const ANCHOR_OR_ALIAS = /(?:^|[\s[\]{},])[&*][^\s[\]{},]/gm;

const YAML_VERSION = "1.1";
/** A `%YAML` directive for any version but 1.1 (directives stand at the start of a line). */
const OTHER_YAML_VERSION = /^%YAML(?![ \t]+1\.1[ \t]*(?:#.*)?\r?$)/m;
const TAG_PREFIX = "tag:yaml.org,2002:";
const BOOL = `${TAG_PREFIX}bool`;
const INT = `${TAG_PREFIX}int`;
const FLOAT = `${TAG_PREFIX}float`;

// PyYAML's resolvers where the yaml library's YAML 1.1 differs (docs/features/blueprints.md)
/** Booleans: `y` and `n` stay text. */
const PY_TRUE = /^(?:yes|Yes|YES|true|True|TRUE|on|On|ON)$/;
const PY_FALSE = /^(?:no|No|NO|false|False|FALSE|off|Off|OFF)$/;
/** A decimal int has no leading zero (`0123` is octal, `089` is text). */
const PY_DECIMAL = /^[-+]?(?:0|[1-9][0-9_]*)$/;
/** A sexagesimal int starts with 1–9 (`1:30` is 90, `00:00:15` and `07:00` are text). */
const PY_SEXAGESIMAL = /^[-+]?[1-9][0-9_]*(?::[0-5]?[0-9])+$/;
/** A float needs a dot; an exponent needs a sign (`1e5`, `1.5e3` and `.` are text). */
const PY_FLOAT =
  /^(?:[-+]?[0-9][0-9_]*\.[0-9_]*(?:[eE][-+][0-9]+)?|[-+]?\.[0-9_]+(?:[eE][-+][0-9]+)?)$/;

/** The library's own tests, by which its tags are found (checked by a test on every update). */
const LIBRARY_TEST = {
  decimal: "^[-+]?[0-9][0-9_]*$",
  sexagesimal: "^[-+]?[0-9][0-9_]*(?::[0-5]?[0-9])+$",
  float: "^[-+]?(?:[0-9][0-9_]*)?\\.[0-9_]*$",
} as const;
/** bool true, bool false, decimal int, sexagesimal int, float exponent (dropped), float. */
const EXPECTED_REPLACEMENTS = 6;

const inputTag: ScalarTag = {
  tag: INPUT_TAG,
  resolve: (value: string) => ({ [INPUT_TAG]: value }),
};

/**
 * The library's YAML 1.1 tags with PyYAML's rules, plus `!input`. Throws when the library's tags
 * are not the ones known here (an update changed them), so no file is read by other rules.
 */
export function pyYamlTags(tags: Tags): Tags {
  let replaced = 0;
  const out: Tags = [];

  for (const tag of tags) {
    const scalar = tag as ScalarTag;
    const source = scalar.test?.source ?? "";
    if (scalar.tag === BOOL) {
      out.push({ ...scalar, test: scalar.identify?.(true) ? PY_TRUE : PY_FALSE });
      replaced += 1;
    } else if (scalar.tag === INT && source === LIBRARY_TEST.decimal) {
      out.push({ ...scalar, test: PY_DECIMAL });
      replaced += 1;
    } else if (scalar.tag === INT && source === LIBRARY_TEST.sexagesimal) {
      out.push({ ...scalar, test: PY_SEXAGESIMAL });
      replaced += 1;
    } else if (scalar.tag === FLOAT && /\[eE\]/.test(source)) {
      // PyYAML has no float without a dot: `1e5` is text
      replaced += 1;
    } else if (scalar.tag === FLOAT && source === LIBRARY_TEST.float) {
      out.push({
        ...scalar,
        test: PY_FLOAT,
        resolve: (text) => parseFloat(text.replace(/_/g, "")),
      });
      replaced += 1;
    } else {
      out.push(tag);
    }
  }

  if (replaced !== EXPECTED_REPLACEMENTS) {
    throw new Error(`yaml library tags changed: ${replaced} of ${EXPECTED_REPLACEMENTS} found`);
  }
  return [...out, inputTag];
}

/**
 * The tree of a blueprint text, or why it cannot be read. The caller checks the size first and runs
 * the gate (core `checkBlueprint`) on the tree.
 */
export function readHaYaml(text: string): HaYamlResult {
  // Another version would switch the library to other rules (and other tags) while parsing
  if (OTHER_YAML_VERSION.test(text))
    return { isOk: false, problem: { code: GATE_PROBLEM.unreadable, path: "" } };

  // A character HA reads differently (NEL, LS and PS are line breaks for PyYAML only) would let
  // HA see keys and tags this check never saw: such a text is refused, never repaired
  const unsafe = unsafePosition(text);
  if (unsafe !== null) {
    return {
      isOk: false,
      problem: { code: GATE_PROBLEM.unreadable, path: "", params: lineOf(text, unsafe) },
    };
  }

  // Reading costs time per node and per line: a text with far more nodes than the gate lets through
  // is refused before parsing
  if (countMatches(text, NODE_MARK) > MAX_TREE_NODES) {
    return {
      isOk: false,
      problem: { code: GATE_PROBLEM.limit, path: "", params: { max: MAX_TREE_NODES } },
    };
  }
  if (countOf(text, "\n") > MAX_LINES) {
    return {
      isOk: false,
      problem: { code: GATE_PROBLEM.limit, path: "", params: { maxLines: MAX_LINES } },
    };
  }

  // The library looks each alias up among all anchors before it (15 000 anchors with an alias each
  // ran past the time limit); real blueprints use a handful
  if (countMatches(text, ANCHOR_OR_ALIAS) > MAX_ANCHORS_AND_ALIASES) {
    return {
      isOk: false,
      problem: {
        code: GATE_PROBLEM.tooManyAliases,
        path: "",
        params: { max: MAX_ANCHORS_AND_ALIASES },
      },
    };
  }

  const doc = parseDocument(text, {
    version: YAML_VERSION,
    // The library compares each key with all before it (quadratic: 30 000 keys take 20 s);
    // `problemOfDuplicateKeys` does the same check in one pass
    uniqueKeys: false,
    customTags: pyYamlTags,
    // Not "silent": that would also drop the error for a second document
    logLevel: "error",
    prettyErrors: false,
  });

  const parseProblem = problemOfErrors(doc, text);
  if (parseProblem) return { isOk: false, problem: parseProblem };

  const duplicateProblem = problemOfDuplicateKeys(doc, text);
  if (duplicateProblem) return { isOk: false, problem: duplicateProblem };

  const directiveProblem = problemOfDirectives(doc);
  if (directiveProblem) return { isOk: false, problem: directiveProblem };

  const tagProblem = problemOfTags(doc, text);
  if (tagProblem) return { isOk: false, problem: tagProblem };

  if (!/[\r\n]$/.test(text)) dropFinalLineBreak(doc, text);

  try {
    return { isOk: true, tree: doc.toJS({ maxAliasCount: MAX_ALIAS_COUNT }) as unknown };
  } catch (error) {
    // The library only throws here for aliases: too many, or one that names no anchor
    const message = error instanceof Error ? error.message : "";
    const code = /alias count/i.test(message)
      ? GATE_PROBLEM.tooManyAliases
      : GATE_PROBLEM.unreadable;
    return { isOk: false, problem: { code, path: "" } };
  }
}

/** Where the first character HA must not get stands (`HA_UNSAFE_TEXT`); a BOM at the start is fine. */
function unsafePosition(text: string): number | null {
  const start = text.startsWith("\ufeff") ? 1 : 0;
  const match = HA_UNSAFE_TEXT.exec(text.slice(start));
  return match ? match.index + start : null;
}

function countOf(text: string, character: string): number {
  let count = 0;
  for (
    let index = text.indexOf(character);
    index !== -1;
    index = text.indexOf(character, index + 1)
  )
    count += 1;
  return count;
}

/** Matches of a global pattern, counted without building a list of them. */
function countMatches(text: string, pattern: RegExp): number {
  let count = 0;
  pattern.lastIndex = 0;
  while (pattern.exec(text) !== null) count += 1;
  return count;
}

function problemOfErrors(doc: Document, text: string): GateProblem | null {
  const error = doc.errors[0];
  if (!error) return null;

  // Only where; the library's message may quote the foreign text
  return { code: GATE_PROBLEM.unreadable, path: "", params: lineOf(text, error.pos[0]) };
}

/**
 * A key twice in one mapping, compared like the library's own `uniqueKeys` (same node, or scalars
 * with the same value), with a set per mapping instead of comparing every pair.
 */
function problemOfDuplicateKeys(doc: Document, text: string): GateProblem | null {
  let found: GateProblem | null = null;

  visit(doc, {
    Map(_key, map) {
      const seen = new Set<unknown>();
      for (const { key } of map.items) {
        // Aliases and collections as keys never equal another key here; the tag check refuses
        // collections, an alias stays what it was for the library
        if (!isScalar(key)) continue;
        if (seen.has(key.value)) {
          found = {
            code: GATE_PROBLEM.duplicateKey,
            path: "",
            params: lineOf(text, key.range?.[0]),
          };
          return visit.BREAK;
        }
        seen.add(key.value);
      }
      return undefined;
    },
  });
  return found;
}

/** `%YAML` other than 1.1 changes the rules (caught before parsing as well), `%TAG` what a tag means. */
function problemOfDirectives(doc: Document): GateProblem | null {
  const { directives } = doc;
  if (directives?.yaml.version !== YAML_VERSION) return { code: GATE_PROBLEM.unreadable, path: "" };
  const handles = Object.entries(directives?.tags ?? {});
  const isDefault = handles.every(([handle, prefix]) => handle === "!!" && prefix === TAG_PREFIX);
  return isDefault ? null : { code: GATE_PROBLEM.forbiddenTag, path: "" };
}

/** Only `!input` on a plain text; every other tag (`!!str` included) refuses the file. */
function problemOfTags(doc: Document, text: string): GateProblem | null {
  let found: GateProblem | null = null;

  visit(doc, {
    Node(_key, node) {
      if (isAlias(node) || node.tag === undefined) return undefined;
      if (node.tag === INPUT_TAG && isScalar(node)) return undefined;
      found = { code: GATE_PROBLEM.forbiddenTag, path: "", params: lineOf(text, node.range?.[0]) };
      return visit.BREAK;
    },
    Pair(_key, pair) {
      // A mapping or a list as a key: PyYAML refuses it, JSON cannot hold it
      if (isCollection(pair.key)) {
        found = { code: GATE_PROBLEM.unreadable, path: "" };
        return visit.BREAK;
      }
      return undefined;
    },
  });
  return found;
}

/** PyYAML keeps no line break of a block scalar that ends the file without one. */
function dropFinalLineBreak(doc: Document, text: string): void {
  visit(doc, {
    Scalar(_key, node) {
      const isBlock = node.type === Scalar.BLOCK_LITERAL || node.type === Scalar.BLOCK_FOLDED;
      const end = node.range?.[1] ?? 0;
      if (isBlock && end >= text.length && typeof node.value === "string") {
        if (node.value.endsWith("\n")) node.value = node.value.slice(0, -1);
      }
    },
  });
}

/** Line and column (from 1) of a position in the text. */
function lineOf(text: string, position: number | undefined): Record<string, number> | undefined {
  if (position === undefined || position < 0) return undefined;
  const before = text.slice(0, position);
  const line = (before.match(/\n/g)?.length ?? 0) + 1;
  const column = position - before.lastIndexOf("\n");
  return { line, column };
}
