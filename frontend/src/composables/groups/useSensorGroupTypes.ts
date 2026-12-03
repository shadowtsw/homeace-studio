import { computed, ref, type ComputedRef } from "vue";

import { SENSOR_GROUP_TYPES } from "@/constants/groupHelpers";
import { fetchSensorGroupTypes } from "@/services/groupHelpersService";

/** HA's list, once per page load: it changes only with an HA update. Null until it arrived. */
const fromHa = ref<string[] | null>(null);
let loading: Promise<void> | null = null;

function load(): void {
  loading ??= fetchSensorGroupTypes().then(
    (types) => {
      fromHa.value = types;
    },
    (error: unknown) => {
      // Without HA's list every type HomeAce Studio knows is offered; HA refuses one it lacks.
      console.error("Loading the sensor group types failed", error);
      loading = null;
    },
  );
}

/**
 * The "Typ" choices of a sensor group: what HA's own form offers, in its order (2025.8 has no
 * "Erster verfügbarer Wert"), read like the kinds; until then every type HomeAce Studio knows.
 */
export function useSensorGroupTypes(): {
  types: ComputedRef<readonly string[]>;
  /** The order of the members counts only for "Erster verfügbarer Wert". */
  hasFirstAvailable: ComputedRef<boolean>;
} {
  load();
  const types = computed(() => fromHa.value ?? SENSOR_GROUP_TYPES);

  return { types, hasFirstAvailable: computed(() => types.value.includes("first_available")) };
}

/** Forgets HA's list; for tests. */
export function forgetSensorGroupTypes(): void {
  fromHa.value = null;
  loading = null;
}
