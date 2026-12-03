/**
 * Words of HA's own page that HomeAce keeps as its own, because HA hands them out to its page only
 * (`ui.components.attributes.names.*` of HA's frontend), and that HA changed with a release. The locales hold
 * the word of the newest HA; against an older HA, the word that HA still shows comes from here.
 */
type OlderWord = {
  language: string;
  /** The key in our locales. */
  key: string;
  /** The release that brought the new word ("2026.12"); every HA before it shows `word`. */
  before: string;
  word: string;
};

const OLDER_WORDS: readonly OlderWord[] = [
  // HA 2026.12 says "Nombre descriptivo"
  {
    language: "es",
    key: "flow.attributes.friendly_name",
    before: "2026.12",
    word: "Nombre (alias)",
  },
];

/** "2026.11.3" → 202611; null for anything else. */
function releaseOf(version: string): number | null {
  const match = /^(\d{4})\.(\d{1,2})(?:\.|$)/.exec(version);

  return match ? Number(match[1]) * 100 + Number(match[2]) : null;
}

export type OlderHaWordOptions = {
  language: string;
  key: string;
  /** HA's version, as the catalog names it; unknown means the newest words. */
  haVersion: string | undefined;
};

/** The word this (older) HA shows on its own page instead of ours; null when ours is the one. */
export function olderHaWord({ language, key, haVersion }: OlderHaWordOptions): string | null {
  const release = haVersion === undefined ? null : releaseOf(haVersion);
  if (release === null) return null;

  const older = OLDER_WORDS.find((item) => item.language === language && item.key === key);
  const before = older ? releaseOf(older.before) : null;

  return older && before !== null && release < before ? older.word : null;
}
