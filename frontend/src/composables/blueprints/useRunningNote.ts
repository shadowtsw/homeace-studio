import { useIntervalFn } from "@vueuse/core";
import { ref, watch } from "vue";

import { fetchRunning } from "@/services/blueprintsService";

/**
 * How often a hint "Läuft gerade" asks whether a run is in progress, while there is something to
 * save: the save lines here and the rows of a card (`useRunningRows`).
 */
export const RUNNING_POLL_MS = 5000;

export type RunningNoteOptions = {
  entityId: () => string;
  /** Whether there is something to save; only then it asks. */
  isWanted: () => boolean;
  /**
   * Asks at once when there comes something to save, not only at the next poll: a name typed and
   * confirmed within a few seconds still gets the note (0.17.3, question 6).
   */
  asksWhenWanted?: boolean;
};

/**
 * Point 11 of the rest package: saving ends a run in progress, so the save line says so while one
 * runs; asked again every few seconds while there is something to save.
 */
export function useRunningNote({ entityId, isWanted, asksWhenWanted = false }: RunningNoteOptions) {
  const isRunning = ref(false);

  async function ask(): Promise<void> {
    if (!isWanted()) {
      isRunning.value = false;
      return;
    }
    const asked = entityId();
    const running = await fetchRunning([asked]).catch((): string[] => []);
    if (asked === entityId()) isRunning.value = running.includes(asked);
  }

  useIntervalFn(ask, RUNNING_POLL_MS, { immediateCallback: true });
  if (asksWhenWanted) watch(isWanted, () => void ask());
  return { isRunning };
}
