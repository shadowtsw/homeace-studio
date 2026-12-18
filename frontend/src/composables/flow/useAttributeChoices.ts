import { computed, ref, watch, type ComputedRef, type Ref } from "vue";

import { useStateWords } from "@/composables/texts/useStateWords";
import { fetchAttributes } from "@/services/editorService";
import type { AttributeSource } from "@/types/editor";
import { attributesWithNames } from "@/utils/flow/stateWords";

/**
 * The attributes to choose from: those the entities have right now, without those HA leaves out. Empty until
 * HA answered; typing one works all the same. An ingredient of a blueprint has no entity to ask: there it
 * is what HA has names for at the kinds it can be (0.17.0, Fund 43).
 */
export function useAttributeChoices(
  source: Ref<AttributeSource | undefined>,
): ComputedRef<string[]> {
  const attributes = ref<string[]>([]);
  const lookup = useStateWords();

  async function load(entityIds: string[]): Promise<void> {
    try {
      const found = Object.values(await fetchAttributes(entityIds)).flat();
      attributes.value = found;
    } catch (error) {
      console.error("Loading the attributes failed", error);
    }
  }

  watch(
    () => source.value?.entityIds.join(",") ?? "",
    (ids) => {
      attributes.value = [];
      if (ids !== "") void load(ids.split(","));
    },
    { immediate: true },
  );

  return computed(() => {
    const { places = [], hidden = [] } = source.value ?? {};
    const named = attributesWithNames({ of: { entityIds: [], places }, lookup: lookup.value });

    return [...new Set([...attributes.value, ...named])].filter((name) => !hidden.includes(name));
  });
}
