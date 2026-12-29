import { computed, type ComputedRef, type Ref } from "vue";

import type { ChipEdit, ValueEditor } from "@/types/editor";
import { inputStepOf, inputTypeOf } from "@/utils/flow/inputField";

import { useKnownOptions } from "./useKnownOptions";

/** Menus without a config path ("Aktion hinzufügen") from this length get the wide two-column form. */
const LONG_MENU = 8;
const LINE_BREAK = /[\r\n]/;

type UseChipEditorLookOptions = {
  edit: Ref<ChipEdit>;
  /** The editor of the way the value is given right now. */
  editor: ComputedRef<ValueEditor>;
};

/** What the chip editor's window looks like for its value, and which kind of field it shows. */
export function useChipEditorLook({ edit, editor }: UseChipEditorLookOptions) {
  /** The editors of every way the value can be given, so switching between them never changes the size. */
  const editorTypes = computed(() => [
    editor.value.type,
    ...(edit.value.variants ?? []).map((item) => item.editor.type),
  ]);
  /** The entity picker needs the room, so a popover that may show it has it from the start. */
  const isWide = computed(() => editorTypes.value.includes("entity"));
  /** The same for the formula window: a value that can be a formula has it from the start (0.18). */
  const hasFormulaSide = computed(() => editorTypes.value.includes("template"));
  const isLongMenu = computed(
    () =>
      edit.value.path.length === 0 &&
      editor.value.type === "choice" &&
      editor.value.options.length > LONG_MENU,
  );
  // A one-line field drops the line breaks of its text, whatever HA's selector says
  const isMultiline = computed(() => {
    const { value } = edit.value;
    const hasLineBreak = typeof value === "string" && LINE_BREAK.test(value);

    return editor.value.type === "text" && (editor.value.isMultiline || hasLineBreak);
  });
  const isMultiple = computed(() => {
    const current = editor.value;
    const canPickSeveral =
      current.type === "entity" || current.type === "area" || current.type === "choice";

    return canPickSeveral && current.isMultiple;
  });
  const isOptionsOnly = useKnownOptions(editor);
  /** One click takes the value: an entity, or an option of the targets. */
  const takesAClick = computed(() => editor.value.type === "entity" || isOptionsOnly.value);
  const inputType = computed(() => inputTypeOf(editor.value));
  const inputStep = computed(() => inputStepOf(editor.value));

  return {
    isWide,
    hasFormulaSide,
    isLongMenu,
    isMultiline,
    isMultiple,
    takesAClick,
    inputType,
    inputStep,
  };
}
