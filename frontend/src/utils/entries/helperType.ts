import { ENTRY_KIND } from "@/constants/entries";
import { GROUP_KINDS } from "@/constants/groupHelpers";
import { HELPER_TYPES } from "@/constants/helpers";
import type { Entry } from "@/types/entry";

/**
 * The text key for what kind of helper an entry is ("Zahl", "Leuchten-Gruppe"), from the words
 * HomeAce already has; null for anything else, and for helpers it does not know (other integrations),
 * which then just say "Helfer".
 */
export function helperTypeKey(
  entry: Pick<Entry, "kind" | "domain" | "isGroupHelper">,
): string | null {
  if (entry.kind !== ENTRY_KIND.helper) return null;
  if (entry.isGroupHelper) {
    return (GROUP_KINDS as readonly string[]).includes(entry.domain)
      ? `group.kinds.${entry.domain}`
      : null;
  }
  return (HELPER_TYPES as readonly string[]).includes(entry.domain)
    ? `helper.types.${entry.domain}`
    : null;
}
