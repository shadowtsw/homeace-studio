import { i18n } from "@/i18n";

/** At most this many are named in a sentence; the rest is counted ("und 2 weitere"). */
const NAMED = 3;

/**
 * Names for a sentence of a toast: each once, in quotes, at most three; the rest is counted with
 * the text `moreKey` (`{names}`, `{count}`). With `areDistinct` the names stand for different
 * things and every one is said: two entries called the same are two, and the sentence counts two.
 */
export function listedNames({
  names,
  moreKey,
  areDistinct = false,
}: {
  names: string[];
  moreKey: string;
  areDistinct?: boolean;
}): string {
  const { t } = i18n.global;
  const unique = areDistinct ? names : [...new Set(names)];
  const named = unique
    .slice(0, NAMED)
    .map((name) => t("blueprints.own.quoted", { name }))
    .join(", ");
  const more = unique.length - NAMED;

  return more > 0 ? t(moreKey, { names: named, count: more }, more) : named;
}
