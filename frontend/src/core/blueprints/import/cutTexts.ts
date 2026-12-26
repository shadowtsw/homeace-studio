// Copied from core/blueprints/import/cutTexts.ts by scripts/sync-core.mjs. Edit it there and run the script.
import type { CutTexts } from "./blueprintFormat";
import { hasHtmlTag } from "./htmlTags";
import { hasOwn, isRecord, own, plainText } from "./tree";

/** Each side of the example is shown in one line of at most this many characters. */
const SHOWN_LENGTH = 120;

/**
 * Names and descriptions that lose a part between `<` and `>` (`plainText`, the protection stays):
 * how many, and the first as it was and as it is taken, for the note in the import preview (review
 * 16.12., finding 13: before, "Lux < 30 und Bewegung > 0" became "Lux  0" without a word). Only the
 * blueprint's own texts and those of its inputs and sections; values like a default are no texts.
 *
 * @param header - The `blueprint:` part the gate let through.
 * @returns null when no text lost a part.
 */
export function cutTextsOf(header: unknown): CutTexts | null {
  if (!isRecord(header)) return null;
  const texts = [own(header, "name"), own(header, "description"), own(header, "author")];
  const inputs = own(header, "input");
  for (const definition of isRecord(inputs) ? Object.values(inputs) : []) {
    if (!isRecord(definition)) continue;
    texts.push(own(definition, "name"), own(definition, "description"));
    const inner = hasOwn(definition, "input") ? own(definition, "input") : null;
    for (const item of isRecord(inner) ? Object.values(inner) : []) {
      if (isRecord(item)) texts.push(own(item, "name"), own(item, "description"));
    }
  }

  const cut = texts.filter(hasHtmlTag);
  const first = cut[0];
  if (first === undefined) return null;

  return {
    count: cut.length,
    before: plainText({ text: first, maxLength: SHOWN_LENGTH, keepTags: true }),
    after: plainText({ text: first, maxLength: SHOWN_LENGTH }),
  };
}
