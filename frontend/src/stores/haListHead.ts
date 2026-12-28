import { ref } from "vue";

import { isAnswerTooLarge, isPassing, type HaList } from "@/services/api";
import {
  LIST_STATE,
  listStateOf,
  withKept,
  type ListItem,
  type ListState,
} from "@/utils/live/haList";

/** What a list of HA says about itself, for the stores that keep one. */
export function createHaListHead() {
  /** Whether something missing in the list is really gone, or HA is only starting. */
  const listState = ref<ListState>(LIST_STATE.unread);
  /** The last answer was over HomeAce's limit: asking again by a timer only gets the same. */
  const isTooLarge = ref(false);

  /**
   * Notes it and returns the items to show (`withKept`). The items are set after that: whoever
   * watches them asks here what a missing one means.
   */
  function read<T extends ListItem>(answer: { list: HaList<T>; known: readonly T[] }): T[] {
    listState.value = listStateOf(answer.list);
    isTooLarge.value = false;
    return withKept(answer);
  }

  /** Reading it again failed for now: the list stays as it is, and `useListRetry` asks again. */
  function readFailed(error: unknown): void {
    noteSize(error);
    if (listState.value === LIST_STATE.whole && isPassing(error)) {
      listState.value = LIST_STATE.outdated;
    }
  }

  function noteSize(error: unknown): void {
    isTooLarge.value = isAnswerTooLarge(error);
  }

  return { listState, isTooLarge, read, readFailed, noteSize };
}
