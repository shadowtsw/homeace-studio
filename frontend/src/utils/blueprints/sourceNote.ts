import { storedSourceUrl } from "@/core/blueprints/import/sourceUrl";

/**
 * What the import preview says about the source link (0.17.0): nothing while the link is kept as it
 * was given, the stored link when a part of it was dropped, or that none is kept. Never the dropped
 * part itself: it may be an access token.
 */
export type SourceNote = { kind: "stored"; url: string } | { kind: "none" };

/** The `source_url` a pasted text or file names in its `blueprint:` block, as typed; null if none. */
export function rawSourceUrlIn(text: string): string | null {
  const match = /^[ \t]+source_url:[ \t]*(.*)$/m.exec(text);
  const value = (match?.[1] ?? "").trim().replace(/^(["'])(.*)\1$/, "$2");
  return value === "" ? null : value;
}

/** The note for a link as it was given (a typed link, or the `source_url` of a text); null for none. */
export function sourceNoteOf(raw: string | null): SourceNote | null {
  if (raw === null || raw.trim() === "") return null;
  const stored = storedSourceUrl(raw);
  if (stored === null) return { kind: "none" };
  // The stored link differs from the given one only where a user, password, query or fragment fell off
  const given = new URL(raw.trim());
  const isCut =
    given.username !== "" || given.password !== "" || given.search !== "" || given.hash !== "";
  return isCut ? { kind: "stored", url: stored } : null;
}
