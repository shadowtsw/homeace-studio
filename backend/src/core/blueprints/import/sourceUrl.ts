// Copied from core/blueprints/import/sourceUrl.ts by scripts/sync-core.mjs. Edit it there and run the script.
/** Longest source link a blueprint keeps (`source_url`); a longer one is dropped, never cut. */
export const SOURCE_URL_MAX_LENGTH = 2000;

/**
 * The source link as a blueprint keeps it (`source_url`): only http(s), without user, password,
 * query and fragment, so no access token (`?token=…` of a private GitHub file) lands in HA's file,
 * its backups or a shared file. One rule for every way in: a fetched link, the `source_url` of a
 * pasted text or a file, the link the backend gets on import, an own blueprint's card "Identität"
 * (`ownSourceUrl`; owner 15.12.: http and https everywhere). null for anything else, never kept.
 *
 * @example storedSourceUrl("https://me:secret@example.com/a.yaml?token=abc#x") // "https://example.com/a.yaml"
 */
export function storedSourceUrl(link: string): string | null {
  const trimmed = link.trim();
  if (trimmed === "" || trimmed.length > SOURCE_URL_MAX_LENGTH || /\s/.test(trimmed)) return null;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if ((url.protocol !== "https:" && url.protocol !== "http:") || url.hostname === "") return null;
  url.username = "";
  url.password = "";
  url.search = "";
  url.hash = "";
  // The parser encodes what it must (an IDN host, spaces never get here): still within the limit
  return url.href.length <= SOURCE_URL_MAX_LENGTH ? url.href : null;
}
