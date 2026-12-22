import { useIntervalFn } from "@vueuse/core";
import { ref, watch, type Ref } from "vue";

import { fetchRunning } from "@/services/blueprintsService";

/** As often as the running line of the save line asks (`useRunningNote`). */
const RUNNING_POLL_MS = 5000;

/** The server's limit per question (`RunningFlowsDto`). */
const RUNNING_MAX = 1000;

/**
 * Which of these automations and scripts are in a run right now, for a hint on each row before the
 * click (0.17.3, question 6). Asked at once when the rows change and every few seconds after; no
 * rows, no question. A failed question counts as "nothing runs": a hint, never a lock.
 */
export function useRunningRows(entityIds: () => readonly string[]): Ref<ReadonlySet<string>> {
  const running = ref<ReadonlySet<string>>(new Set());

  async function ask(): Promise<void> {
    const asked = entityIds().slice(0, RUNNING_MAX);
    if (asked.length === 0) {
      running.value = new Set();
      return;
    }
    const answer = await fetchRunning([...asked]).catch((): string[] => []);
    running.value = new Set(answer);
  }

  useIntervalFn(ask, RUNNING_POLL_MS, { immediateCallback: true });
  watch(
    () => entityIds().join(" "),
    () => void ask(),
  );
  return running;
}
