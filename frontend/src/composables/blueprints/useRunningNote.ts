import { useIntervalFn } from "@vueuse/core";
import { ref } from "vue";

import { fetchRunning } from "@/services/blueprintsService";

/** How often the save line asks whether a run is in progress, while there is something to save. */
const RUNNING_POLL_MS = 5000;

export type RunningNoteOptions = {
  entityId: () => string;
  /** Whether there is something to save; only then it asks. */
  isWanted: () => boolean;
};

/**
 * Point 11 of the rest package: saving ends a run in progress, so the save line says so while one
 * runs; asked again every few seconds while there is something to save.
 */
export function useRunningNote({ entityId, isWanted }: RunningNoteOptions) {
  const isRunning = ref(false);
  useIntervalFn(
    async () => {
      if (!isWanted()) {
        isRunning.value = false;
        return;
      }
      const asked = entityId();
      const running = await fetchRunning([asked]).catch((): string[] => []);
      if (asked === entityId()) isRunning.value = running.includes(asked);
    },
    RUNNING_POLL_MS,
    { immediateCallback: true },
  );
  return { isRunning };
}
