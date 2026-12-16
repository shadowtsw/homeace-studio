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
 * A finding: "<", an optional "/", a tag name (a letter, then letters, digits, "-") and after it
 * white space, "/" or ">" (no space after "<": `< script>` is no tag, as for a browser); also
 * `<!--…-->`, `<!…>` and `<?…>`. One without its ">" on its line (finding 13 v3) is a finding
 * only when its name is one of `UNCLOSED_TAGS` or an attribute with "=" follows on the line
 * (`<img src=x`, `<a href=…`); it then goes to the end of its line, else it stays ("Lux<Schwelle
 * und Bewegung", "a<b c"). script, style,
 * iframe, object, embed and template go with their content (to the end of the text when they are
 * not closed, embed then only its tag); of the others only the tag. Inside Jinja only those six
 * count. Cutting may join a new tag (`<scr<b>ipt>`), so the search runs again until nothing is
 * found, at most `MAX_TAG_PASSES` times; after that every "<" and ">" goes.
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
 */
export function stripTags(input: string): TagStrip {
  let text = input.length > MAX_TAG_INPUT ? input.slice(0, MAX_TAG_INPUT) : input;
  let removed = 0;
  let steps = 0;

  for (let pass = 1; pass <= MAX_TAG_PASSES; pass += 1) {
    const normal = normalize(text);
    const scan = findTags(normal.text);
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
const isNamePart = (character: string | undefined): boolean =>
  isNameStart(character) || (character !== undefined && /[\d-]/.test(character));
const isSpace = (character: string | undefined): boolean =>
  character !== undefined && /\s/.test(character);

/** The real tags of a normalized text as [start, end) spans, in order and apart. */
function findTags(text: string): { found: [number, number][]; steps: number } {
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
    if (jinjaEnd === null && (pair === "{{" || pair === "{%")) {
      jinjaEnd = pair === "{{" ? "}}" : "%}";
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
  let nameEnd = nameStart + 1;
  while (isNamePart(text[nameEnd])) nameEnd += 1;

  const after = text[nameEnd];
  if (!(after === ">" || after === "/" || isSpace(after))) return -1;
  const name = text.slice(nameStart, nameEnd);
  const isContent = CONTENT_TAGS.has(name);
  if (isInJinja && !isContent) return -1;

  const gt = after === ">" ? nameEnd : search.find(">", nameEnd);
  const lineEnd = search.lineEnd(nameEnd);
  if (gt === -1 || gt > lineEnd) {
    // Without its ">": only a dangerous name or an attribute with "=" makes it a finding
    const assignment = search.assignment(nameEnd);
    const hasAssignment = assignment !== -1 && assignment < lineEnd;
    if (!UNCLOSED_TAGS.has(name) && !hasAssignment) return -1;
  }
  const end = gt !== -1 && gt <= lineEnd ? gt + 1 : lineEnd;
  if (isEnd || !isContent) return end;

  const closing = search.find(`</${name}`, end);
  // embed has no content of its own: without an end tag only the tag goes
  if (closing === -1) return name === VOID_CONTENT_TAG ? end : text.length;
  return closeOf(closing);
}
