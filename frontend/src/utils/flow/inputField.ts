import type { ValueEditor } from "@/types/editor";

/** Editors whose one-line field has a type of its own; every other one is typed as text. */
const INPUT_TYPES: ReadonlySet<ValueEditor["type"]> = new Set(["number", "time", "date"]);

/** The `type` of the one-line field in the chip editor. */
export const inputTypeOf = ({ type }: ValueEditor): string =>
  INPUT_TYPES.has(type) ? type : "text";

/** The `step` of that field: whole seconds for a time, any number unless the editor says one. */
export function inputStepOf(editor: ValueEditor): number | "any" | undefined {
  if (editor.type === "time") return 1;
  return editor.type === "number" ? (editor.step ?? "any") : undefined;
}
