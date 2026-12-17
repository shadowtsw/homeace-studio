// Copied from core/blueprints/import/htmlTags.ts by scripts/sync-core.mjs. Edit it there and run the script.
/**
 * HTML tags in a name or description from outside (review 16.12., finding 13 v2, owner: "nur echte
 * Befunde entfernen"). Only real tags go; "Lux < 30 und Bewegung > 0", "a<b", "x <= 5", "<3",
 * "<https://…>" and Jinja like "{{ x < 3 }}" stay as written.
 *
 * To find them, a copy of the text is normalized: NFKC (a full-width "＜" is "<"), the entities
 * `&lt;` `&#60;` `&#x3c;` (also without ";") decoded, invisible characters dropped, lower case.
 * What goes is cut out of the original text, so everything else stays exactly as it was.
 *
 * A finding: "<", an optional "/", a letter, and the tag name read on as a browser reads it, up to
 * white space, "/" or ">" (`<x_y onclick=…>` is a tag; no space after "<": `< script>` is none);
 * also `<!--…-->`, `<!…>` and `<?…>`. A tag with its ">" on the same line is a finding; one whose
 * ">" comes on a later line (counter-review G3) when its name is one of `UNCLOSED_TAGS` or an "="
 * stands before the ">" (`<div` line break `onmouseover=…>`), else it stays ("Lux<Schwelle und
 * Bewegung", line break, "Wert > 5"). One without any ">" (finding 13 v3) is a finding only when
 * its name is one of `UNCLOSED_TAGS` or an attribute with "=" follows on the line (`<img src=x`);
 * it then goes to the end of its line, else it stays ("a<b c"). A link like
 * `<https://example.com/a?b=1>` or `<mailto:a@b.de>` stays unless it carries an event attribute
 * (`/onfocus=`). script, style, iframe, object, embed and template go with their content (to the
 * end of the text when they are not closed, embed then only its tag); of the others only the tag.
 * Only in a formula (`isTemplate`) is Jinja `{{ … }}` or `{% … %}` (with its end) left alone but
 * for those six. Cutting may join a new tag (`<<b>script>`), so the search runs again until nothing
 * is found, at most `MAX_TAG_PASSES` times; after that every "<" and ">" goes.
 *
 * Every pattern is a plain scan: each character is looked at a fixed number of times per pass.
 */

import { createSearch, type Search } from "./tagSearch";

/** Longer texts are cut to this before anything else (the gate refuses longer ones anyway). */
export const MAX_TAG_INPUT = 100_000;
/** Passes of search and cut; real texts need one, a nested trick one per level. */
export const MAX_TAG_PASSES = 8;

/** Tags that go with what is between them and their end tag. */
const CONTENT_TAGS: ReadonlySet<string> = new Set([
  "script",
  "style",
  "iframe",
  "object",
  "embed",
  "template",
]);

/** Tags that are a finding even without their ">" and without an attribute (finding 13 v3). */
const UNCLOSED_TAGS: ReadonlySet<string> = new Set([
  ...CONTENT_TAGS,
  "svg",
  "math",
  "img",
  "link",
  "meta",
  "base",
  "form",
  "input",
]);

/** The one of them that is complete without an end tag. */
const VOID_CONTENT_TAG = "embed";
/** How Jinja starts and ends; looked up by two characters, shorter than any prototype name. */
const JINJA_ENDS: Readonly<Record<string, string>> = { "{{": "}}", "{%": "%}" };
/** Longer names are in none of the lists above. */
const LONGEST_LISTED_NAME = 16;
/** Links a text may write in "<" and ">"; `<javascript:…>` is none of them. */
const LINK_SCHEMES = ["http:", "https:", "mailto:"];

/** The entities that can write "<", ">", "/", "!" and "?", with or without ";". */
const ENTITY = /&(?:#(\d{1,8})|#x([\da-f]{1,6})|(lt|gt|sol|excl|quest));?/iy;
const NAMED: Record<string, string> = { lt: "<", gt: ">", sol: "/", excl: "!", quest: "?" };

export type TagStrip = {
  text: string;
  /** How many tags (with content) went; 0: the text is unchanged. */
  removed: number;
  /** Passes of search and cut that ran. */
  passes: number;
  /** Characters looked at and searches run, over all passes (to prove the scan stays linear). */
  steps: number;
};

/**
 * Control, zero-width, direction and soft-hyphen characters (a line break stays): never shown,
 * and never between "<" and a tag name.
 */
export function isInvisible(character: string): boolean {
  const code = character.codePointAt(0) ?? 0;
  const isControl = (code < 0x20 && code !== 0x0a) || (code >= 0x7f && code < 0xa0);
  const isZeroWidthOrMark =
    (code >= 0x200b && code <= 0x200f) || (code >= 0x2060 && code <= 0x2064);
  const isDirection = (code >= 0x202a && code <= 0x202e) || (code >= 0x2066 && code <= 0x2069);

  return isControl || isZeroWidthOrMark || isDirection || code === 0xfeff || code === 0xad;
}

/**
 * The text without its real HTML tags.
 *
 * @example stripTags("<b>Wichtig</b>: Lux < 30").text // "Wichtig: Lux < 30"
 * @example stripTags("Hallo<script>alert(1)</script>!").text // "Hallo!"
 * @param isTemplate - A formula: Jinja in it is no text (`{{ a<b and c>d }}` stays).
 */
export function stripTags(input: string, { isTemplate = false } = {}): TagStrip {
  let text = input.length > MAX_TAG_INPUT ? input.slice(0, MAX_TAG_INPUT) : input;
  let removed = 0;
  let steps = 0;

  for (let pass = 1; pass <= MAX_TAG_PASSES; pass += 1) {
    const normal = normalize(text);
    const scan = findTags(normal.text, isTemplate);
    steps += scan.steps;
    if (scan.found.length === 0) return { text, removed, passes: pass, steps };

    removed += scan.found.length;
    text = cutOut(text, normal, scan.found);
  }

  // Still something after the last pass: every "<" and ">" goes
  const normal = normalize(text);
  const brackets: [number, number][] = [];
  for (let index = 0; index < normal.text.length; index += 1) {
    const character = normal.text[index];
    if (character === "<" || character === ">") brackets.push([index, index + 1]);
  }
  steps += normal.text.length;
  if (brackets.length > 0) removed += 1;

  return { text: cutOut(text, normal, brackets), removed, passes: MAX_TAG_PASSES, steps };
}

/** Whether the text has a real HTML tag. */
export function hasHtmlTag(text: unknown): text is string {
  return typeof text === "string" && stripTags(text).removed > 0;
}

/** The normalized copy and, for each of its UTF-16 units, the original span it came from. */
type Normal = { text: string; starts: number[]; ends: number[] };

function normalize(text: string): Normal {
  const parts: string[] = [];
  const starts: number[] = [];
  const ends: number[] = [];
  let index = 0;

  while (index < text.length) {
    let raw: string;
    let next: number;
    ENTITY.lastIndex = index;
    const entity = text[index] === "&" ? ENTITY.exec(text) : null;
    if (entity) {
      raw = entityText(entity);
      next = index + entity[0].length;
    } else {
      raw = String.fromCodePoint(text.codePointAt(index) ?? 0);
      next = index + raw.length;
    }

    if (!isInvisible(raw)) {
      const piece = raw.normalize("NFKC").toLowerCase();
      for (let unit = 0; unit < piece.length; unit += 1) {
        starts.push(index);
        ends.push(next);
      }
      parts.push(piece);
    }
    index = next;
  }

  return { text: parts.join(""), starts, ends };
}

function entityText(entity: RegExpExecArray): string {
  const [whole, decimal, hex, name] = entity;
  if (name) return NAMED[name.toLowerCase()] ?? whole;
  const code = decimal ? Number(decimal) : Number.parseInt(hex ?? "", 16);
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
}

/** The original text without the spans of these findings (in the normalized copy). */
function cutOut(text: string, normal: Normal, found: [number, number][]): string {
  const kept: string[] = [];
  let from = 0;
  for (const [start, end] of found) {
    const cutStart = normal.starts[start] ?? text.length;
    kept.push(text.slice(from, cutStart));
    from = normal.ends[end - 1] ?? text.length;
  }
  kept.push(text.slice(from));
  return kept.join("");
}

const isNameStart = (character: string | undefined): boolean =>
  character !== undefined && character >= "a" && character <= "z";

/** The real tags of a normalized text as [start, end) spans, in order and apart. */
function findTags(text: string, isTemplate: boolean): { found: [number, number][]; steps: number } {
  const found: [number, number][] = [];
  const search = createSearch(text);
  let jinjaEnd: string | null = null;
  let steps = 0;
  let index = 0;

  while (index < text.length) {
    steps += 1;
    const character = text[index];
    const pair = text.slice(index, index + 2);
    if (jinjaEnd !== null && pair === jinjaEnd) {
      jinjaEnd = null;
      index += 2;
      continue;
    }
    // Jinja only in a formula, and only with its end: a name never hides a tag behind "{{"
    const jinjaClose: string | undefined = JINJA_ENDS[pair];
    if (isTemplate && jinjaEnd === null && jinjaClose && search.find(jinjaClose, index + 2) > -1) {
      jinjaEnd = jinjaClose;
      index += 2;
      continue;
    }
    const end = character === "<" ? tagEnd(text, index, jinjaEnd !== null, search) : -1;
    if (end < 0) {
      index += 1;
      continue;
    }
    found.push([index, end]);
    index = end;
  }

  return { found, steps: steps + search.count() };
}

/** Where the finding starting with the "<" at `start` ends, or -1 when it is none. */
function tagEnd(text: string, start: number, isInJinja: boolean, search: Search): number {
  /** Just after the next ">" on this line, or the line's end. */
  const closeOf = (from: number): number => {
    const gt = search.find(">", from);
    const lineEnd = search.lineEnd(from);
    return gt !== -1 && gt < lineEnd ? gt + 1 : lineEnd;
  };

  if (text.startsWith("<!--", start)) {
    const end = search.find("-->", start + 4);
    return end === -1 ? search.lineEnd(start) : end + 3;
  }
  const second = text[start + 1];
  if (second === "!" || second === "?") return closeOf(start + 1);

  const isEnd = second === "/";
  const nameStart = isEnd ? start + 2 : start + 1;
  if (!isNameStart(text[nameStart])) return -1;
  // The name as a browser reads it (counter-review G3): `<x_y`, `<a=1` and `<a.b` are tags too
  const ends = [search.space(nameStart), search.find("/", nameStart), search.find(">", nameStart)];
  const nameEnd = Math.min(...ends.map((at) => (at === -1 ? text.length : at)));
  const name = nameEnd - nameStart <= LONGEST_LISTED_NAME ? text.slice(nameStart, nameEnd) : "";
  const isContent = CONTENT_TAGS.has(name);
  if (isInJinja && !isContent) return -1;

  const close = search.find(">", nameEnd);
  const lineEnd = search.lineEnd(nameEnd);
  const isDangerous = UNCLOSED_TAGS.has(name);
  let end: number;
  if (close !== -1) {
    if (!isEnd && isLink(text, { nameStart, close }, search)) return -1;
    // Its ">" on a later line: only a dangerous name or an "=" before the ">" makes it a finding
    const equals = search.find("=", nameEnd, "= before >");
    const hasEquals = equals !== -1 && equals < close;
    if (close > lineEnd && !isDangerous && !hasEquals) return -1;
    end = close + 1;
  } else {
    // Without any ">": only a dangerous name or an attribute with "=" on the line
    const assignment = search.assignment(nameEnd);
    if (!isDangerous && (assignment === -1 || assignment > lineEnd)) return -1;
    end = lineEnd;
  }
  if (isEnd || !isContent) return end;

  const closing = search.find(`</${name}`, end);
  // embed has no content of its own: without an end tag only the tag goes
  if (closing === -1) return name === VOID_CONTENT_TAG ? end : text.length;
  return closeOf(closing);
}

/**
 * A link like `<https://example.com/a?b=1>` up to `close` (its ">"): no white space, quote or "<"
 * in it. A browser reads "/name=" in it as an attribute, so an event (`/onfocus=`) or a style
 * makes it a tag.
 */
function isLink(
  text: string,
  { nameStart, close }: { nameStart: number; close: number },
  search: Search,
): boolean {
  if (!LINK_SCHEMES.some((scheme) => text.startsWith(scheme, nameStart))) return false;
  const isInside = (at: number): boolean => at !== -1 && at < close;
  const breaks = ['"', "'", "<"].map((needle) => search.find(needle, nameStart));
  if ([search.space(nameStart), ...breaks].some(isInside)) return false;
  if (!isInside(search.find("=", nameStart, "= in a link"))) return true;
  return !["/on", "/style"].some((needle) => isInside(search.find(needle, nameStart)));
}
