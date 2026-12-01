import { ref, type Ref } from "vue";

import { toggleItem } from "@/utils/list";

type UseValuesInputOptions = {
  /** What is chosen, as text. */
  selected: Ref<string[]>;
  /** What the editor starts with; `null` is HA's "any state". */
  startValue: unknown;
};

/** Several values in the chip editor, picked from suggestions or typed (states, trigger IDs). */
export function useValuesInput({ selected, startValue }: UseValuesInputOptions) {
  const isAny = ref(startValue === null);
  /** A value being typed; it is not chosen until it is added (or applied). */
  const typed = ref("");

  function toggleValue(value: string): void {
    isAny.value = false;
    selected.value = toggleItem({ items: selected.value, item: value });
  }

  /** "Any state" excludes all others, and any other state excludes it. */
  function toggleAny(): void {
    isAny.value = !isAny.value;
    if (isAny.value) selected.value = [];
  }

  /** Adds what was typed. @returns false when there was nothing. */
  function addTyped(): boolean {
    const value = typed.value.trim();
    typed.value = "";

    if (value === "") return false;

    isAny.value = false;
    if (!selected.value.includes(value)) selected.value = [...selected.value, value];

    return true;
  }

  return { isAny, typed, toggleValue, toggleAny, addTyped };
}
