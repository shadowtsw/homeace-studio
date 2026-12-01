import { ref, type Ref } from "vue";

import { toggleItem } from "@/utils/list";

type UseValuesInputOptions = {
  /** What is chosen, as text. */
  selected: Ref<string[]>;
  /** What the editor starts with; `null` is HA's "any state". */
  startValue: unknown;
  /** Exactly one: another one takes its place. */
  isSingle: () => boolean;
  /** What somebody means with what they typed, e.g. the state whose word it is. */
  meaningOf: (typed: string) => string;
};

/** Several values in the chip editor, picked from suggestions or typed (states, trigger IDs). */
export function useValuesInput({
  selected,
  startValue,
  isSingle,
  meaningOf,
}: UseValuesInputOptions) {
  const isAny = ref(startValue === null);
  /** A value being typed; it is not chosen until it is added (or applied). */
  const typed = ref("");

  function toggleValue(value: string): void {
    isAny.value = false;
    selected.value = toggleItem({ items: selected.value, item: value });
  }

  function addValue(value: string): void {
    isAny.value = false;

    if (isSingle()) selected.value = [value];
    else if (!selected.value.includes(value)) selected.value = [...selected.value, value];
  }

  /** "Any state" excludes all others, and any other state excludes it. */
  function toggleAny(): void {
    isAny.value = !isAny.value;
    if (isAny.value) selected.value = [];
  }

  /** Adds what was typed. @returns false when there was nothing. */
  function addTyped(): boolean {
    const text = typed.value.trim();
    typed.value = "";

    if (text === "") return false;

    addValue(meaningOf(text));

    return true;
  }

  return { isAny, typed, toggleValue, toggleAny, addValue, addTyped };
}
