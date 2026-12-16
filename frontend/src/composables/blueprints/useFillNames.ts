import { computed } from "vue";

import { useBlueprintFillStore } from "@/stores/blueprintFillStore";
import { useLookupsStore } from "@/stores/lookupsStore";

/** Names of everything a thing field can hold in the fill-in form: entities, devices, areas. */
export function useFillNames() {
  const fillStore = useBlueprintFillStore();
  const lookups = useLookupsStore();

  return computed<Record<string, string>>(() => ({
    ...Object.fromEntries(lookups.areas.map((area) => [area.areaId, area.name])),
    ...Object.fromEntries(fillStore.devices.map((device) => [device.deviceId, device.name])),
    ...lookups.entityNames,
  }));
}
