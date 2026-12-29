import { defineStore } from "pinia";
import { computed, ref } from "vue";

import { useAuthStore } from "@/stores/authStore";
import { PLACE, type ContainerFacts, type Place } from "@/types/surroundings";
import { readSurroundings } from "@/utils/surroundings";

/**
 * Where HomeAce runs and what is there: the only place in the UI that knows (app, demo app, own
 * container, demo). Filled once at start from the answer of `GET /api/preferences`
 * (preferencesStore). Until then nothing is known, and the UI behaves as in the app.
 *
 * Whether there is a login to keep alive is another question, answered before anything loads:
 * `authStore`. So a container opened while HA is away is known as one before its facts are.
 */
export const useSurroundingsStore = defineStore("surroundings", () => {
  const place = ref<Place | null>(null);
  /** Started without a login on HOMEACE_NO_LOGIN_UNSAFE: the strip at the top (TopStrips). */
  const isNoLoginUnsafe = ref(false);
  /** Set only in the own container. */
  const container = ref<ContainerFacts | null>(null);

  /** The container, before the answer came: what depends on its facts is better not said. */
  const isContainerUnread = computed(
    () => useAuthStore().mode === "session" && container.value === null,
  );

  /**
   * The demo app: the "DEMO" mark shows, and what has no part in trying it out is left out (AI
   * access, "In HA öffnen"). False in the local demo.
   */
  const isDemoAddon = computed(() => place.value === PLACE.demoApp);

  /** @param answer - `surroundings` as the backend sent it, unchecked. */
  function set(answer: unknown): void {
    const known = readSurroundings(answer);
    place.value = known.place;
    isNoLoginUnsafe.value = known.isNoLoginUnsafe;
    container.value = known.container;
  }

  return { place, isNoLoginUnsafe, container, isContainerUnread, isDemoAddon, set };
});
