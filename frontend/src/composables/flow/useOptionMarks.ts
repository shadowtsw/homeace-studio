import { computed, type ComputedRef } from "vue";

import { useStateText } from "@/composables/texts/useStateText";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { DisplayFlow } from "@/types/editor";
import { hasOptionChips, markUnknownOptions } from "@/utils/flow/markUnknownOptions";

/**
 * The flow with its options the targets do not have marked, for every place that shows actions: an
 * automation or script, a blueprint and a place for own steps. It loads the entity list once, where
 * a shown flow has such a value.
 */
export function useOptionMarks(
  flow: ComputedRef<DisplayFlow | null>,
): ComputedRef<DisplayFlow | null> {
  const lookups = useLookupsStore();
  const stateText = useStateText();
  /** An empty answer (HA still starting) must not make every redraw ask again. */
  let hasAsked = false;

  return computed(() => {
    const shown = flow.value;
    if (!shown) return null;

    // Asked only by who draws the flow: an eager watch would build flows nobody shows
    if (!hasAsked && lookups.entities.length === 0 && hasOptionChips(shown)) {
      hasAsked = true;
      queueMicrotask(() => void lookups.loadEntities());
    }
    return markUnknownOptions({ flow: shown, entities: lookups.entities, stateText });
  });
}
