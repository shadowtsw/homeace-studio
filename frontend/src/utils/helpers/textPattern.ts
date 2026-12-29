/**
 * A text helper's pattern, tried in the browser before the text is sent (0.18): HA 2026.12 drops a
 * text off its pattern without a word and writes it into its log, also a password. HA reads it as a
 * Python regular expression and looks from the start only. JavaScript reads some of it differently;
 * what it cannot read the same way counts as unreadable, so it never refuses more than HA.
 */

/** Python's `\w` and `\d` take letters and digits of every script, JavaScript's only ASCII ones. */
const SHORTHANDS: Record<string, { inClass: string | null; outside: string }> = {
  w: { inClass: "\\p{L}\\p{N}_", outside: "[\\p{L}\\p{N}_]" },
  W: { inClass: null, outside: "[^\\p{L}\\p{N}_]" },
  d: { inClass: "\\p{Nd}", outside: "\\p{Nd}" },
  D: { inClass: "\\P{Nd}", outside: "\\P{Nd}" },
};

/** Word ends differ with umlauts; `\A` and `\Z` JavaScript would read as the letters. */
const UNREADABLE_ESCAPES = /[bBAZ]/;
/** Punctuation Python lets a backslash stand before without a meaning of its own. */
const PLAIN_PUNCTUATION = /[ !"#%&',\-:;<=>@_`~]/;
const BACKSLASH = "\\";

type Translated = { text: string; length: number } | null;

function translateEscape(next: string, isInClass: boolean): Translated {
  if (UNREADABLE_ESCAPES.test(next)) return null;

  const shorthand = SHORTHANDS[next];
  if (shorthand) {
    const text = isInClass ? shorthand.inClass : shorthand.outside;
    return text === null ? null : { text, length: 2 };
  }
  // "\-" inside a class stays: a bare "-" there would make a range
  const isPlain = PLAIN_PUNCTUATION.test(next) && !(isInClass && next === "-");

  return { text: isPlain ? next : `${BACKSLASH}${next}`, length: 2 };
}

/** Python's source as JavaScript reads it with the `u` flag; null where the meaning would differ. */
function toJavaScript(pattern: string): string | null {
  let source = "";
  let isInClass = false;

  for (let index = 0; index < pattern.length;) {
    const char = pattern.charAt(index);

    if (char === BACKSLASH) {
      const escape = translateEscape(pattern.charAt(index + 1), isInClass);
      if (!escape) return null;
      source += escape.text;
      index += escape.length;
      continue;
    }
    if (!isInClass && char === "[") {
      // A "]" right at the start is a character for Python, an empty class for JavaScript
      if (/^\[\^?\]/.test(pattern.slice(index))) return null;
      isInClass = true;
    } else if (isInClass && char === "]") {
      isInClass = false;
    }
    source += char;
    index += 1;
  }

  return source;
}

/**
 * @returns Whether HA would take the text, or null when the browser cannot read the pattern.
 * @example matchesHaPattern({ pattern: "[a-z]+", text: "abc1" }) // true, HA looks from the start
 */
export function matchesHaPattern({
  pattern,
  text,
}: {
  pattern: string;
  text: string;
}): boolean | null {
  const source = toJavaScript(pattern);
  if (source === null) return null;

  try {
    return new RegExp(`^(?:${source})`, "u").test(text);
  } catch {
    return null;
  }
}
