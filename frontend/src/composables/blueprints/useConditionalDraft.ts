import { ref, toRaw } from "vue";

import type { FieldKind } from "@/core/blueprints/import/blueprintFormat";
import { SIMPLE_KIND, type SimpleCondition } from "@/core/blueprints/form/conditional";
import { emptyValue, newCondition, type DraftValue } from "@/utils/blueprints/conditionalValues";

/** The rows "Wenn … → Wert" and "Sonst" as the dialog edits them. */
export type ConditionalDraft = {
  rows: { conditions: SimpleCondition[]; value: DraftValue }[];
  otherwise: DraftValue;
};

/** What the menu of a row offers, like a step's menu in the flow editor. */
export const ROW_ACTION = {
  up: "up",
  down: "down",
  duplicate: "duplicate",
  remove: "remove",
} as const;

/**
 * The draft of "Je nachdem" (0.17 D1) with a key per row that moves with it, so a moved row keeps
 * its fields: start from a value, add a row, move, copy or delete one.
 */
export function useConditionalDraft() {
  const draft = ref<ConditionalDraft | null>(null);
  /** Keys that move with the rows, so a moved row keeps its fields. */
  const rowKeys = ref<number[]>([]);
  let nextRowKey = 1;

  /** Starts over from this draft (a copy); null closes it. */
  function start(seed: ConditionalDraft | null): void {
    if (seed === null) {
      draft.value = null;
      return;
    }
    draft.value = structuredClone(seed);
    rowKeys.value = draft.value.rows.map(() => nextRowKey++);
  }

  /** A new row at the end: "Jemand ist zu Hause" with an empty value of the field. */
  function addRow(field: FieldKind): void {
    if (!draft.value) return;
    draft.value.rows.push({
      conditions: [newCondition(SIMPLE_KIND.presence)],
      value: emptyValue(field),
    });
    rowKeys.value.push(nextRowKey++);
  }

  function rowAction(row: number, action: string): void {
    const current = draft.value;
    if (!current || !current.rows[row]) return;
    const move = (to: number): void => {
      const [item] = current.rows.splice(row, 1);
      const [key] = rowKeys.value.splice(row, 1);
      current.rows.splice(to, 0, item!);
      rowKeys.value.splice(to, 0, key!);
    };
    if (action === ROW_ACTION.up && row > 0) move(row - 1);
    else if (action === ROW_ACTION.down && row < current.rows.length - 1) move(row + 1);
    else if (action === ROW_ACTION.duplicate) {
      current.rows.splice(row + 1, 0, structuredClone(toRaw(current.rows[row]!)));
      rowKeys.value.splice(row + 1, 0, nextRowKey++);
    } else if (action === ROW_ACTION.remove) {
      current.rows.splice(row, 1);
      rowKeys.value.splice(row, 1);
    }
  }

  return { draft, rowKeys, start, addRow, rowAction };
}
