// Copied from core/entries/plainName.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { isWellFormedText } from "../blueprints/import/tree";

/** C0 and C1 control characters and DEL: a tab, a line break, an escape. */
const CONTROL_CHARACTER = /\p{Cc}/u;

/**
 * Whether a name may go into HA's files or registry as it is (0.18.0): no control character (a tab,
 * a line break, an escape) and no half of a character pair. One rule for every name HomeAce writes
 * (entries, scenes, helpers, areas, labels, folders); the backend refuses others with
 * `ENTRY_NAME_CHARACTERS`, the folder and area dialogs say it before the click.
 *
 * @example isPlainName("Flur aus") // true
 * @example isPlainName("Flur" + String.fromCharCode(9) + "aus") // false: a tab
 */
export function isPlainName(value: unknown): boolean {
  return typeof value === "string" && isWellFormedText(value) && !CONTROL_CHARACTER.test(value);
}

const SPACE = " ";

/** C0 controls, DEL and C1 controls: the code units `\p{Cc}` stands for. */
function isControlUnit(unit: number): boolean {
  return unit < 0x20 || (unit >= 0x7f && unit <= 0x9f);
}

function isHighSurrogate(unit: number): boolean {
  return unit >= 0xd800 && unit <= 0xdbff;
}

function isLowSurrogate(unit: number): boolean {
  return unit >= 0xdc00 && unit <= 0xdfff;
}

/**
 * The name with every run of control characters and halves of character pairs replaced by one
 * space, so it passes `isPlainName`. For names HomeAce suggests from an old HA name (the copy's
 * name, a tidy-up target): a tab in the old name must not block the suggestion.
 *
 * @example plainNameOf("Flur" + String.fromCharCode(9, 10) + "aus") // "Flur aus"
 */
export function plainNameOf(text: string): string {
  let result = "";
  let isInRun = false;

  for (let index = 0; index < text.length; index++) {
    const unit = text.charCodeAt(index);
    const next = text.charCodeAt(index + 1);

    if (isHighSurrogate(unit) && isLowSurrogate(next)) {
      result += text.slice(index, index + 2);
      index++;
      isInRun = false;
    } else if (isControlUnit(unit) || isHighSurrogate(unit) || isLowSurrogate(unit)) {
      if (!isInRun) result += SPACE;
      isInRun = true;
    } else {
      result += text[index];
      isInRun = false;
    }
  }

  return result;
}
