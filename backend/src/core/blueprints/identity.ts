// Copied from core/blueprints/identity.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { MAX_NAME_LENGTH } from "./blueprintFormat";
import type { Recipe } from "./recipe";

/**
 * The card "Identität" of an own blueprint (0.17, owner 11.12., sharing question A): name, short
 * explanation, author and source link. All plain text, empty unless typed, never filled in by
 * HomeAce (no HA user name). The frontend limits the fields; the backend checks the source again.
 */
export const IDENTITY_MAX_LENGTH = {
  name: MAX_NAME_LENGTH,
  description: 2000,
  author: MAX_NAME_LENGTH,
  sourceUrl: 2000,
} as const;

/**
 * The source link as it is stored: only `https://`, without user, password, query and fragment
 * (the same rule as the link kept when getting a blueprint). "" for an empty field; null for a text
 * that is no https link, which is never saved.
 */
export function ownSourceUrl(text: string): string | null {
  const trimmed = text.trim();
  if (trimmed === "") return "";
  if (trimmed.length > IDENTITY_MAX_LENGTH.sourceUrl || /\s/.test(trimmed)) return null;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.hostname === "") return null;
  url.username = "";
  url.password = "";
  url.search = "";
  url.hash = "";
  return url.href;
}

/** The recipe's source as an own blueprint may keep it: empty, or already in the stored form. */
export function isOwnSourceUrl(recipe: Pick<Recipe, "sourceUrl">): boolean {
  return recipe.sourceUrl === "" || ownSourceUrl(recipe.sourceUrl) === recipe.sourceUrl;
}
