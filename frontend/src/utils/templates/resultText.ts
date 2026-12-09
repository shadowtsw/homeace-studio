import { formatNumber } from "@/utils/formatNumber";

/** The longest result shown; HA's answer may be a whole list. */
const MAX_RESULT_LENGTH = 300;

export type ResultWords = { yes: string; no: string; empty: string };

/**
 * HA's result of a formula as one line of plain text: true/false in words with a mark, numbers in
 * the UI language, lists and objects as JSON, cut when very long.
 *
 * @example resultText({ result: true, locale: "de", words }) // "✓ wahr"
 * @example resultText({ result: 22.5, locale: "de", words }) // "22,5"
 */
export function resultText({
  result,
  locale,
  words,
}: {
  result: unknown;
  locale: string;
  words: ResultWords;
}): string {
  if (result === true) return `✓ ${words.yes}`;
  if (result === false) return `✗ ${words.no}`;
  if (result === null || result === undefined || result === "") return words.empty;
  if (typeof result === "number") return formatNumber({ value: result, locale });

  const text = typeof result === "string" ? result : JSON.stringify(result);
  return text.length > MAX_RESULT_LENGTH ? `${text.slice(0, MAX_RESULT_LENGTH - 1)}…` : text;
}
