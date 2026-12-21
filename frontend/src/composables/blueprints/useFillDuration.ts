import { computed, ref, type ComputedRef } from "vue";

import { FIELD_KIND } from "@/core/blueprints/import/blueprintFormat";
import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import type { ValueEditor } from "@/types/editor";
import { editorForSelector } from "@/utils/flow/valueEditors";

type DurationEditor = Extract<ValueEditor, { type: "duration" }>;

/**
 * How a tile shows a duration (0.17.3, Fund 76): in words like its chip in the flow, a click opens
 * the fields of the flow's chip editor. The tile asks the flow which editor the value gets, so both
 * take the same values: one that the fields cannot hold exactly (a formula, "5 min", finer than a
 * millisecond, negative where the selector has no sign) stays a text field, the way the tile has
 * for formulas; one that is no text at all is only shown.
 */
export function useFillDuration({
  ingredient,
  shown,
}: {
  ingredient: () => Ingredient;
  /** What the tile shows: the value, else the default. */
  shown: ComputedRef<unknown>;
}) {
  /**
   * While its text is typed, a duration stays a text field, even once the text reads as one: the
   * field must not turn into a chip under the cursor ("5 min" changed to "0:05:00").
   */
  const isTyping = ref(false);

  const editor = computed((): ValueEditor | null => {
    const own = ingredient();
    if (own.field !== FIELD_KIND.duration) return null;
    return editorForSelector({
      selector: { duration: own.selector.options },
      value: shown.value,
    });
  });

  /** The fields' editor, while they can hold the value. */
  const durationEditor = computed((): DurationEditor | null =>
    editor.value?.type === "duration" && !isTyping.value ? editor.value : null,
  );
  /** A duration the fields cannot hold, written as text: it is edited as that text. */
  const isDurationText = computed(
    () =>
      editor.value !== null &&
      durationEditor.value === null &&
      (isTyping.value || typeof shown.value === "string"),
  );

  return { durationEditor, isDurationText, isTyping };
}
