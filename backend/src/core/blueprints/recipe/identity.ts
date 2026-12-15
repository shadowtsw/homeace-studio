// Copied from core/blueprints/recipe/identity.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { MAX_NAME_LENGTH } from "../import/blueprintFormat";
import { SOURCE_URL_MAX_LENGTH, storedSourceUrl } from "../import/sourceUrl";
import { isRecord, own } from "../import/tree";

/**
 * The card "Identität" of an own blueprint (0.17, owner 11.12., sharing question A): name, short
 * explanation, author and source link. All plain text, empty unless typed, never filled in by
 * HomeAce (no HA user name). The frontend limits the fields; the backend checks the source again.
 */
export const IDENTITY_MAX_LENGTH = {
  name: MAX_NAME_LENGTH,
  description: 2000,
  author: MAX_NAME_LENGTH,
  sourceUrl: SOURCE_URL_MAX_LENGTH,
} as const;

/**
 * The source link as it is stored: the rule of every kept source link (`storedSourceUrl`: http or
 * https, without user, password, query and fragment; owner 15.12.: one rule everywhere). "" for an
 * empty field; null for a text that is no http(s) link, which is never saved.
 */
export function ownSourceUrl(text: string): string | null {
  return text.trim() === "" ? "" : storedSourceUrl(text);
}

/**
 * The source of a recipe as it was sent, before the reader cuts or drops anything: missing, empty
 * or an http(s) link (query and the like are cut, not refused). Anything else is refused, so a
 * `javascript:` or `ftp:` link is never dropped without a word.
 */
export function isOwnSourceUrl(sent: unknown): boolean {
  const sourceUrl = isRecord(sent) ? own(sent, "sourceUrl") : undefined;
  return (
    sourceUrl === undefined || (typeof sourceUrl === "string" && ownSourceUrl(sourceUrl) !== null)
  );
}
