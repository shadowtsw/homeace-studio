/** What HA takes for punctuation in a sentence for Assist, in every version the app supports. */
const PUNCTUATION = ".。,，?¿？؟!¡！;；:：";
/** After a word newer versions take a full stop ("öffne tür. bitte"). */
const PUNCTUATION_IN_SENTENCE = PUNCTUATION.replace(".", "");
/** A letter, number or "_", as HA's regular expressions count them. */
const WORD = String.raw`[\p{L}\p{N}_]`;
const NO_WORD = String.raw`[^\p{L}\p{N}_]`;

/** HA's own rules: at the start, at the end, right before a word, right after a word. */
const RULES = [
  `^[${PUNCTUATION}]`,
  `[${PUNCTUATION}]$`,
  `(?<=${NO_WORD})[${PUNCTUATION}]+(?=${WORD})`,
  `(?<=${WORD})[${PUNCTUATION_IN_SENTENCE}]+(?=${NO_WORD})`,
].map((rule) => new RegExp(rule, "u"));

/** "{area}" stands for a word; what is inside is no part of the sentence. */
const LIST_REFERENCE = /(?<!\\)\{[^{}]*\}/gu;

/**
 * Whether HA refuses a sentence because of its punctuation. Only what all supported versions refuse
 * counts; whatever else one of them does not take, it says when the flow is saved.
 *
 * @example hasPunctuation("mach licht an.") // true
 * @example hasPunctuation("stelle 21,5 grad ein") // false
 */
export function hasPunctuation(sentence: string): boolean {
  const text = sentence.replace(LIST_REFERENCE, "");

  return RULES.some((rule) => rule.test(text));
}
