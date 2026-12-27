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
