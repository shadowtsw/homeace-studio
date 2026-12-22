import { i18n } from "@/i18n";
import type { RenameResult, SkipReason } from "@/services/renameService";

export type RenameToast = { text: string; tone?: "error" };

/** At most this many entries are named in a sentence; the rest is counted ("und 2 weitere"). */
const NAMED = 3;

/**
 * Which sentence says a reason. "Verweise" unticked and places HomeAce never writes read the same:
 * the dialog said both before the click.
 */
const SENTENCE: Record<SkipReason, string> = {
  failed: "skippedFailed",
  unreachable: "skippedUnreachable",
  blueprint: "skippedBlueprint",
  manual: "skipped",
  unticked: "skipped",
};
/** The unexpected ones first: the dialog could not say them before the click. */
const ORDER = ["skippedFailed", "skippedUnreachable", "skippedBlueprint", "skipped"];

/**
 * The toasts after "Entity-ID ändern": the new ID with the places really rewritten, then one sentence
 * per reason that names the entries still on the old ID (0.17.3, Session 154: a bare count left the
 * user without a way to find them, the old ID is gone from every list by then).
 */
export function renameToasts(result: RenameResult): RenameToast[] {
  const { t } = i18n.global;
  const quoted = (name: string): string => t("blueprints.own.quoted", { name });
  const listed = (names: string[]): string => {
    const unique = [...new Set(names)];
    const named = unique.slice(0, NAMED).map(quoted).join(", ");
    const more = unique.length - NAMED;
    return more > 0 ? t("renameId.andMore", { names: named, count: more }, more) : named;
  };

  const places = result.updated.reduce((sum, item) => sum + item.count, 0);
  const toasts: RenameToast[] = [
    {
      text:
        places > 0
          ? t("renameId.doneWith", { id: result.entityId, count: places }, places)
          : t("renameId.done", { id: result.entityId }),
    },
  ];

  for (const sentence of ORDER) {
    const group = result.skipped.filter((item) => SENTENCE[item.reason] === sentence);
    if (group.length === 0) continue;
    const entries = new Set(group.map((item) => item.entityId)).size;
    const blueprints = listed(group.flatMap((item) => item.blueprint?.name ?? []));
    toasts.push({
      text: t(
        `renameId.${sentence}`,
        { names: listed(group.map((item) => item.name)), blueprints, count: entries },
        entries,
      ),
      tone: "error",
    });
  }

  return toasts;
}
