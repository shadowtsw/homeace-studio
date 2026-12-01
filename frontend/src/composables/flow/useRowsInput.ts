import { ref } from "vue";

import type { ValueEditor } from "@/types/editor";
import { selectedValues, textValue, timeValue } from "@/utils/flow/editValue";

type UseRowsInputOptions = {
  editor: ValueEditor;
  /** What the editor starts with. */
  startValue: unknown;
};

/** Several values in the chip editor, typed one below the other (times, event types). */
export function useRowsInput({ editor, startValue }: UseRowsInputOptions) {
  const original = editor.type === "rows" ? selectedValues(startValue) : [];
  /** There is always a row to type into. */
  const rows = ref<string[]>(original.length > 0 ? [...original] : [""]);

  function setRow({ index, text }: { index: number; text: string }): void {
    rows.value = rows.value.map((row, position) => (position === index ? text : row));
  }

  function addRow(): void {
    rows.value = [...rows.value, ""];
  }

  function removeRow(index: number): void {
    rows.value = rows.value.filter((_, position) => position !== index);
  }

  /** What the rows hold, without the empty ones; a time nobody touched stays as it is written. */
  function rowValues(input: "text" | "time"): string[] {
    const toValue = input === "time" ? timeValue : textValue;

    return rows.value
      .map((row) => (original.includes(row) ? row : toValue(row)))
      .filter((row) => row !== undefined);
  }

  return { rows, setRow, addRow, removeRow, rowValues };
}
