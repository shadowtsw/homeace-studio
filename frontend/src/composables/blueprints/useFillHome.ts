import { computed } from "vue";

import { useBlueprintFillStore } from "@/stores/blueprintFillStore";
import { useEntriesStore } from "@/stores/entriesStore";
import type { FillHome } from "@/utils/blueprints/fillOrder";

/**
 * Where the automation is that the fill list starts from (0.17.1, Fund 53): while filling in the
 * card "Ort" (folder and area), for a finished entry its own folder and area.
 */
export function useFillHome() {
  const fillStore = useBlueprintFillStore();
  const entriesStore = useEntriesStore();

  return computed((): FillHome => {
    const fill = fillStore.fill;
    if (fill) return { areaId: fill.areaId, folder: fill.categoryPath || null };

    const id = fillStore.session?.entityId;
    const entry = id ? entriesStore.entries.find((item) => item.entityId === id) : undefined;

    return { areaId: entry?.area?.areaId ?? null, folder: entry?.categoryPath ?? null };
  });
}
