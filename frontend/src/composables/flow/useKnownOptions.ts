import { computed, type ComputedRef, type Ref } from "vue";

import { useLookupsStore } from "@/stores/lookupsStore";
import type { ValueEditor } from "@/types/editor";
import { areOptionsKnown } from "@/utils/flow/knownOptions";

/**
 * Whether the window is a choice among options: one value of an action whose targets say what they
 * take. Then there is no field for another one.
 */
export function useKnownOptions(editor: Ref<ValueEditor>): ComputedRef<boolean> {
  const lookups = useLookupsStore();

  return computed(() => {
    const current = editor.value;
    if (current.type !== "values" || !current.isOwnOnly || !current.isSingle) return false;

    return (
      current.stateOf !== undefined &&
      areOptionsKnown({ of: current.stateOf, entities: lookups.entities })
    );
  });
}
