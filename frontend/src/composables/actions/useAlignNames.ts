import { ref, type Ref } from "vue";

import { useEntryDrafts } from "@/composables/studio/useEntryDrafts";
import { ALIGN_NAMES_MAX } from "@/core/entries/alignNames";
import { alignNames, type AlignItem, type AlignResult } from "@/services/entriesService";
import { useCheckupStore } from "@/stores/checkupStore";

/** How far "Alle angleichen" is: rows answered of all rows. */
export type AlignProgress = { done: number; total: number };

/**
 * What came back: one result per row the server answered, and the error that ended the run early
 * (a part lost on the way, HA gone). Rows without a result were not answered: they may or may not be
 * written, the check-up reads them again.
 */
export type AlignRun = { results: AlignResult[]; error: unknown };

export type AlignNames = {
  progress: Ref<AlignProgress | null>;
  align: (items: AlignItem[]) => Promise<AlignRun>;
};

/**
 * "Angleichen" in the name field and on the check-up card, and "Alle angleichen" (0.17.3, questions
 * 4 and 4b): the rows go in parts of {@link ALIGN_NAMES_MAX}, one part after the other, so the card
 * shows how far it is and a lost answer costs one part. Unsaved edits of a flow go on from the name
 * now in its file, as after a rename. The check-up reads again afterwards, whatever happened.
 */
export function useAlignNames(): AlignNames {
  const entryDrafts = useEntryDrafts();
  const checkup = useCheckupStore();
  const progress = ref<AlignProgress | null>(null);

  /** Unsaved edits of a flow whose file now says its name go on from that name. */
  function followNames({ part, answer }: { part: AlignItem[]; answer: AlignResult[] }): void {
    for (const { entityId, result } of answer) {
      const name = part.find((item) => item.entityId === entityId)?.name;
      if (result === "written" && name) entryDrafts.followName({ entityId, name });
    }
  }

  async function align(items: AlignItem[]): Promise<AlignRun> {
    const results: AlignResult[] = [];
    progress.value = { done: 0, total: items.length };
    try {
      for (let start = 0; start < items.length; start += ALIGN_NAMES_MAX) {
        const part = items.slice(start, start + ALIGN_NAMES_MAX);
        const answer = await alignNames(part);
        results.push(...answer);
        followNames({ part, answer });
        progress.value = { done: results.length, total: items.length };
        // HA was lost on the way: the next parts would only fail too
        if (answer.some((row) => row.result === "notTried")) break;
      }
      return { results, error: null };
    } catch (error) {
      return { results, error };
    } finally {
      progress.value = null;
      void checkup.load();
    }
  }

  return { progress, align };
}
