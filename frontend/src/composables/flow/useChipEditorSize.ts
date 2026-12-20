import { computed, type Ref } from "vue";

import { ENTITY_WINDOW, STATES_NOTE_HEIGHT, STATES_WINDOW } from "@/constants/pickerWindows";

/** The size of the windows that pick from a list (0.17.1, Fund 50), kept inside the viewport. Phones keep the sheet. */
export function useChipEditorSize(
  props: { note?: string | null; edit: { liveNote?: unknown } },
  editor: Ref<{ type: string }>,
  flags: { isNarrow: Ref<boolean>; isWide: Ref<boolean>; isTriggerIds: Ref<boolean | undefined> },
) {
  return computed(() => {
    if (flags.isNarrow.value) return undefined;
    const hasNote = Boolean(props.note || props.edit.liveNote);
    const states = editor.value.type === "values" || flags.isTriggerIds.value;
    const extra = hasNote ? STATES_NOTE_HEIGHT : 0;
    let size: { width: number; height: number } | null = null;
    if (states) size = { ...STATES_WINDOW, height: STATES_WINDOW.height + extra };
    if (flags.isWide.value) size = ENTITY_WINDOW;
    if (!size) return undefined;
    const height = `min(${size.height}px, calc(100vh - 24px))`;

    return { width: `${size.width}px`, height, maxHeight: height };
  });
}
