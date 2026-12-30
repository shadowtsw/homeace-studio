import { nextTick, watch, type Ref } from "vue";

import { VALUE_WAY } from "@/utils/flow/toDisplayFlow/formulaWay";

/** The fields of the chip editor that take the cursor. */
const FIELDS = "[data-chip-input], .rows-editor input";

type UseChipEditorFocusOptions = {
  popover: Ref<HTMLElement | null>;
  /** The way the value is given right now. */
  variantKey: Ref<string>;
};

/** Ready to type: when the window opens, and on "Fester Wert" beside a formula. */
export function useChipEditorFocus({ popover, variantKey }: UseChipEditorFocusOptions) {
  function focusField(): void {
    // preventScroll: focusing must not shift the panes (their overflow is hidden, but still scrollable).
    const input = popover.value?.querySelector<HTMLInputElement | HTMLTextAreaElement>(FIELDS);
    input?.focus({ preventScroll: true });
    if (input instanceof HTMLInputElement) input.select();
  }

  // The formula's own editor takes the focus itself
  watch(variantKey, async (key) => {
    if (key !== VALUE_WAY.fixed) return;
    await nextTick();
    focusField();
  });

  return { focusField };
}
