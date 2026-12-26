import type { Entry } from "@/types/entry";

import { helperTypeKey } from "./helperType";

const SUBTITLE_SEPARATOR = " · ";

/**
 * The second line of an entry's row without technical details: kind and where, e.g. "Automation ·
 * Terrasse"; a helper also says which one ("Helfer · Zahl · Terrasse"), unless HomeAce has no word
 * for it. The normal list and the fill list show the same line.
 *
 * @example entrySubtitle({ entry, where: "Terrasse", t }) // "Skript · Terrasse"
 */
export function entrySubtitle({
  entry,
  where,
  t,
}: {
  entry: Entry;
  /** The area, or what stands in for it; left out when empty. */
  where: string | null | undefined;
  t: (key: string) => string;
}): string {
  const helperType = helperTypeKey(entry);
  const parts = [t(`kind.${entry.kind}`), helperType && t(helperType), where];

  return parts.filter(Boolean).join(SUBTITLE_SEPARATOR);
}
