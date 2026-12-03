import { computed, nextTick, ref } from "vue";

/** An input, or a component that exposes focus() such as SelectField. */
export type Focusable = { focus: () => void };

/** One field that must be filled before saving or creating. */
export type RequiredField = {
  key: string;
  /** Its name as the label shows it, for "Noch offen: …". */
  label: string;
  isEmpty: boolean;
  /** Where the cursor goes when it is the first empty one; null when it cannot take it. */
  focusTarget?: () => Focusable | null | undefined;
};

/**
 * Required fields of a form, the same way everywhere: "*" at the name (the form's labels), the
 * save or create button stays clickable but dimmed while one is empty, and a click then saves
 * nothing but outlines every empty one in the warning color, puts the cursor into the first and
 * says "Noch offen: …" next to the button. An outline goes once its field is filled.
 */
export function useRequiredFields(fields: () => RequiredField[]) {
  /** Set by a click on save or create while something was empty. */
  const isAsked = ref(false);

  const missing = computed(() => fields().filter((field) => field.isEmpty));
  const isComplete = computed(() => missing.value.length === 0);
  /** The names for "Noch offen: …"; empty until a click asked for them. */
  const openLabels = computed(() =>
    isAsked.value ? missing.value.map((field) => field.label) : [],
  );

  /** Outlined: asked for and still empty. */
  function isMarked(key: string): boolean {
    return isAsked.value && missing.value.some((field) => field.key === key);
  }

  /**
   * Call first on save or create. True when everything is filled; otherwise marks the empty
   * fields, puts the cursor into the first one and returns false.
   */
  function check(): boolean {
    if (isComplete.value) {
      isAsked.value = false;
      return true;
    }
    isAsked.value = true;
    const first = missing.value[0];
    void nextTick(() => first?.focusTarget?.()?.focus());
    return false;
  }

  /** Forget the marks, e.g. when the form starts over. */
  function reset(): void {
    isAsked.value = false;
  }

  return { isComplete, openLabels, isMarked, check, reset };
}

export type RequiredFields = ReturnType<typeof useRequiredFields>;
