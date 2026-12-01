import { ref, watch, type Ref } from "vue";

import { fetchAttributes } from "@/services/editorService";
import type { AttributeSource } from "@/types/editor";

/**
 * The attributes to choose from: those the entities have right now, without those HA leaves out. Empty until
 * HA answered; typing one works all the same.
 */
export function useAttributeChoices(source: Ref<AttributeSource | undefined>): Ref<string[]> {
  const attributes = ref<string[]>([]);

  async function load(entityIds: string[]): Promise<void> {
    try {
      const found = Object.values(await fetchAttributes(entityIds)).flat();
      const hidden = source.value?.hidden ?? [];
      attributes.value = [...new Set(found)].filter((name) => !hidden.includes(name));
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

  return attributes;
}
