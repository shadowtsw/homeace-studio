import type { BlockChip } from "@/types/editor";
import { isRecord } from "@/utils/record";

import type { Context, Raw } from "./context";

/**
 * What narrows an event trigger beside its event type: `event_data` and `context`. There is no editor
 * for them yet, so they are only shown; without them a trigger for one key of a remote reads as
 * "every zha_event".
 */
const NARROWING = ["event_data", "context"] as const;

/** An empty value in the data of an event. */
const NOTHING = "–";

/** Every level of a value in words: nothing is left out, since the chip cuts a long one itself. */
function wordsOf({ value, context }: { value: unknown; context: Context }): string {
  const words = (item: unknown): string => wordsOf({ value: item, context });
  const { yes, no } = context.texts;

  if (typeof value === "boolean") return value ? yes : no;
  if (value === null || value === "") return NOTHING;
  if (Array.isArray(value)) return `(${value.map(words).join(", ")})`;
  if (isRecord(value)) return `(${pairsOf({ value, context })})`;

  return String(value);
}

const pairsOf = ({ value, context }: { value: Raw; context: Context }): string =>
  Object.entries(value)
    .map(([key, item]) => `${key}: ${wordsOf({ value: item, context })}`)
    .join(", ");

/** A chip each for the data and the context the event must have; none for what is not set. */
export function eventChips({ values, context }: { values: Raw; context: Context }): BlockChip[] {
  return NARROWING.flatMap((key): BlockChip[] => {
    const value = values[key];
    const isNothing = value === undefined || value === null || value === "";
    if (isNothing || (isRecord(value) && Object.keys(value).length === 0)) return [];

    // A formula or a whole ingredient stands for the mapping: its text as it is
    const text = isRecord(value) ? pairsOf({ value, context }) : wordsOf({ value, context });
    // `isSentence`: a blueprint names its places inside the text instead of hiding the rest
    const label = context.texts.labels[key] ?? key;
    return [{ kind: "value", label, text, isCut: true, isSentence: true }];
  });
}
