import { CHECKUP_BATTERY, CHECKUP_TRASH, type CheckupCard } from "@/constants/checkup";

/** The text key of a card's title: the kind of finding, or "Kürzlich gelöscht". */
export function cardTitleKey(card: CheckupCard): string {
  if (card === CHECKUP_BATTERY) return "battery.title";
  return card === CHECKUP_TRASH ? "versions.trash.title" : `checkup.kinds.${card}`;
}

/** The text key of the sentence under a card's title: what its findings mean. */
export function cardHintKey(card: CheckupCard): string {
  if (card === CHECKUP_BATTERY) return "battery.hint";
  return card === CHECKUP_TRASH ? "versions.trash.hint" : `checkup.hints.${card}`;
}

export type DefaultCardOptions = {
  cards: readonly CheckupCard[];
  countOf: (card: CheckupCard) => number;
};

/**
 * The card shown when the check-up opens: the first one with something to do. The trash is no
 * problem to solve, so it is only chosen when nothing else has findings and it has entries.
 */
export function defaultCard({ cards, countOf }: DefaultCardOptions): CheckupCard | null {
  const findingCards = cards.filter((card) => card !== CHECKUP_TRASH);
  const withFindings = findingCards.find((card) => countOf(card) > 0);
  if (withFindings) return withFindings;

  if (cards.includes(CHECKUP_TRASH) && countOf(CHECKUP_TRASH) > 0) return CHECKUP_TRASH;
  return cards[0] ?? null;
}

export type IsNewInOptions = {
  /** As built in, e.g. "0.15.0", "0.15.0-test5", "0.15.0-preview.1". */
  appVersion: string;
  /** "0.15" */
  minor: string | undefined;
};

/** Whether the running version belongs to that minor version (and the card is still news). */
export function isNewIn({ appVersion, minor }: IsNewInOptions): boolean {
  if (!minor) return false;
  return appVersion === minor || appVersion.startsWith(`${minor}.`);
}
