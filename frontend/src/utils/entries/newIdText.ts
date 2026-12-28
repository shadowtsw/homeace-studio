import { i18n } from "@/i18n";

import { listedNames } from "./listedNames";

/** An entry or entity that got a new entity ID in Home Assistant while it was open or edited here. */
export type RenamedThing = { name: string; to: string; hadEdits: boolean };

/** The one message about new entity IDs given in Home Assistant; several at once are one message. */
export function newIdText(renamed: readonly RenamedThing[]): string {
  const { t } = i18n.global;
  const [first, ...others] = renamed;
  if (!first) return "";

  const text =
    others.length === 0
      ? t("toast.newIdInHa", { name: first.name, id: first.to })
      : t("toast.newIdsInHa", {
          names: listedNames({
            names: renamed.map(({ name }) => name),
            moreKey: "renameId.andMore",
            areDistinct: true,
          }),
        });
  const isKept = renamed.some(({ hadEdits }) => hadEdits);
  return isKept ? `${text} ${t("toast.editsKept")}` : text;
}
