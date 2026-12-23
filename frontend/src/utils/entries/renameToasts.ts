import { i18n } from "@/i18n";
import type { RenameResult, SkipReason } from "@/services/renameService";

import { listedNames } from "./listedNames";

/** `isLong`: it names entries the user has to find afterwards, so it stays like one with a button. */
export type RenameToast = { text: string; tone?: "error"; isLong?: true };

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
const MORE_KEY = "renameId.andMore";

/**
 * The form of a sentence that shows no number: "one" or "several". The count itself would pick the
 * form of 1 for 21, 31 … in Russian ("В записи …" for 21 entries).
 */
const oneOrSeveral = (count: number): number => (count === 1 ? 1 : 2);

/**
 * The toasts after "Entity-ID ändern": the new ID with the places really rewritten, then one sentence
 * per reason that names the entries still on the old ID (0.17.3, Session 154: a bare count left the
 * user without a way to find them, the old ID is gone from every list by then).
 */
export function renameToasts(result: RenameResult): RenameToast[] {
  const { t } = i18n.global;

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
    // Each entry once, by its ID: two with the same name are both said, so the form fits the names
    const names = [...new Map(group.map((item) => [item.entityId, item.name])).values()];
    const blueprints = [...new Set(group.flatMap((item) => item.blueprint?.name ?? []))];
    toasts.push({
      text: t(
        `renameId.${sentence}`,
        {
          names: listedNames({ names, moreKey: MORE_KEY, areDistinct: true }),
          blueprints: t(
            "renameId.skippedBlueprintWhere",
            { names: listedNames({ names: blueprints, moreKey: MORE_KEY }) },
            oneOrSeveral(blueprints.length),
          ),
        },
        oneOrSeveral(names.length),
      ),
      tone: "error",
      isLong: true,
    });
  }

  return toasts;
}
