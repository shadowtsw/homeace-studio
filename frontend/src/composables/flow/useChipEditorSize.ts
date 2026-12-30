import { computed, type Ref } from "vue";

import {
  ENTITY_WINDOW,
  SHEET_HEIGHT,
  STATES_NOTE_HEIGHT,
  STATES_WINDOW,
} from "@/constants/pickerWindows";

type SizeFlags = {
  isNarrow: boolean;
  /** The entity window (also with the switch between a number and an entity). */
  isEntity: boolean;
  /** Several values or the triggers of "Ausgelöst durch". */
  isStates: boolean;
  /** A line above the buttons: the states window gets its room on top. */
  hasNote: boolean;
};

/**
 * The size of the windows that pick from a list (0.17.1, Fund 50), kept inside the viewport: width
 * and height on a screen, only a fixed height on a phone (the sheet fills the width), so searching
 * or clicking inside never moves it. Other windows keep their own size (CSS).
 */
export function chipEditorSize({ isNarrow, isEntity, isStates, hasNote }: SizeFlags) {
  if (!isEntity && !isStates) return undefined;
  const extra = !isEntity && hasNote ? STATES_NOTE_HEIGHT : 0;

  if (isNarrow) {
    const height = `min(${(isEntity ? SHEET_HEIGHT.entity : SHEET_HEIGHT.states) + extra}px, 75vh)`;

    return { height, maxHeight: height };
  }
  const size = isEntity ? ENTITY_WINDOW : STATES_WINDOW;
  const height = `min(${size.height + extra}px, calc(100vh - 24px))`;

  return { width: `${size.width}px`, height, maxHeight: height };
}

export function useChipEditorSize(
  props: { note?: string | null; edit: { liveNote?: unknown } },
  editor: Ref<{ type: string }>,
  flags: {
    isNarrow: Ref<boolean>;
    isWide: Ref<boolean>;
    /** The value can be a formula: the window has the formula window's size on both sides (CSS). */
    hasFormulaSide: Ref<boolean>;
    isTriggerIds: Ref<boolean | undefined>;
  },
) {
  const isStates = computed(
    () =>
      !flags.hasFormulaSide.value &&
      (editor.value.type === "values" || Boolean(flags.isTriggerIds.value)),
  );

  return computed(() =>
    chipEditorSize({
      isNarrow: flags.isNarrow.value,
      isEntity: flags.isWide.value,
      isStates: isStates.value,
      hasNote: Boolean(props.note || props.edit.liveNote),
    }),
  );
}
