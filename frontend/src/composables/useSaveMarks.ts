import { ref } from "vue";

import type { SaveMarkState } from "@/components/common/SaveStatusMark.vue";

/** How long the ✓ stays after saving. */
export const SAVED_MARK_MS = 1000;

/**
 * Which field of a form that saves itself is saving or just saved (components/common/SaveStatusMark).
 * One field at a time: a new save moves the mark to its field.
 */
export function useSaveMarks(): {
  markOf: (key: string) => SaveMarkState;
  track: <T>(key: string, work: () => Promise<T>) => Promise<T>;
} {
  const current = ref<{ key: string; state: SaveMarkState } | null>(null);
  let round = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function markOf(key: string): SaveMarkState {
    return current.value?.key === key ? current.value.state : "idle";
  }

  async function track<T>(key: string, work: () => Promise<T>): Promise<T> {
    const mine = ++round;
    clearTimeout(timer);
    current.value = { key, state: "saving" };

    try {
      const result = await work();
      if (mine === round) {
        current.value = { key, state: "saved" };
        timer = setTimeout(() => {
          if (mine === round) current.value = null;
        }, SAVED_MARK_MS);
      }
      return result;
    } catch (error) {
      if (mine === round) current.value = null;
      throw error;
    }
  }

  return { markOf, track };
}
