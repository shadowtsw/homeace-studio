import { i18n } from "@/i18n";

import { listedNames } from "./listedNames";

/** An entry or entity Home Assistant no longer has, and what that took away here. */
export type GoneThing = {
  name: string;
  /** Unsaved edits of it were dropped: they have nowhere to go. */
  hadEdits: boolean;
  /** `shown`: the details showed it; `behind`: it was open in a tab that was not shown. */
  open: "shown" | "behind" | null;
};

/**
 * The one message about things gone in Home Assistant. A tab closing in plain sight needs no word;
 * one behind it does ("Sein Tab ist geschlossen."), or it would just be missing later. Several gone
 * at once are one message, with the tabs counted.
 */
export function goneText(gone: readonly GoneThing[]): string {
  const { t } = i18n.global;
  const [first, ...others] = gone;
  if (!first) return "";

  if (others.length === 0) {
    const { name, hadEdits, open } = first;
    const text = t(hadEdits ? "toast.goneInHaUnsaved" : "toast.goneInHa", { name });
    return open === "behind" ? `${text} ${t("toast.goneTab")}` : text;
  }

  const names = listedNames({
    names: gone.map(({ name }) => name),
    moreKey: "renameId.andMore",
    areDistinct: true,
  });
  const tabs = gone.filter(({ open }) => open !== null).length;
  return [
    t("toast.goneInHaMany", { names }),
    ...(gone.some(({ hadEdits }) => hadEdits) ? [t("toast.goneManyUnsaved")] : []),
    ...(gone.some(({ open }) => open === "behind") ? [t("toast.goneTabs", { n: tabs }, tabs)] : []),
  ].join(" ");
}
