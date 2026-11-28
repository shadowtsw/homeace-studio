import { CHECKUP_KINDS, type CheckupKind } from "@/services/checkupService";

/** The card of deleted automations, scripts and scenes ("Kürzlich gelöscht"). */
export const CHECKUP_TRASH = "trash";

/**
 * Cards of the check-up overview (owner 28.11.: all cards work the same, chosen on the left, their
 * content on the right). One per kind of finding, then the trash; all are always shown, those
 * without anything to do faded, so they never jump.
 */
export type CheckupCard = CheckupKind | typeof CHECKUP_TRASH;

export const CHECKUP_CARDS: readonly CheckupCard[] = [...CHECKUP_KINDS, CHECKUP_TRASH];

export const CHECKUP_CARD_ICON: Record<CheckupCard, string> = {
  gone: "mdi-link-variant-off",
  unavailable: "mdi-wifi-off",
  failed: "mdi-alert-circle-outline",
  unused: "mdi-cancel",
  stale: "mdi-clock-outline",
  trash: "mdi-delete-outline",
};

/** Cards new in a minor version; they carry "Neu" while that version is the running one. */
export const CHECKUP_CARD_NEW_IN: Partial<Record<CheckupCard, string>> = {
  trash: "0.15",
};
