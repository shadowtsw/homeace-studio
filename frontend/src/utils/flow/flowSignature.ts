import { isRecord } from "@/core/blueprints/import/tree";
import type { DisplayBlock, DisplayFlow } from "@/types/editor";

/** A value with its keys in order: HA writing the same keys in its own order is no change. */
function ordered(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(ordered);
  if (!isRecord(value)) return value;
  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .map((key) => [key, ordered(value[key])]),
  );
}

const rawsOf = (blocks: readonly DisplayBlock[]): unknown[] =>
  blocks.map((block) => ordered(block.raw));

/**
 * The blocks of a flow as one text (Fund 69): two flows with the same text hold the same blocks at
 * the same places, so a change written to a place still meets the block it was meant for. The mode
 * is left out, it moves no block.
 */
export function flowSignature(flow: DisplayFlow): string {
  return JSON.stringify([rawsOf(flow.triggers), rawsOf(flow.conditions), rawsOf(flow.actions)]);
}
