import { ref, shallowRef } from "vue";

import type { HaList } from "@/services/api";
import type { EntityIdMove } from "@/utils/drafts";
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
  /** What is missing because it has another entity ID now. */
  const renamed = shallowRef<readonly EntityIdMove[]>([]);

  /**
   * Notes both and returns the items to show (`withKept`). The items are set after that: whoever
   * watches them asks here what a missing one means.
   */
  function read<T extends ListItem>(answer: { list: HaList<T>; known: readonly T[] }): T[] {
    listState.value = listStateOf(answer.list);
    renamed.value = answer.list.renamed ?? [];
    return withKept(answer);
  }

  return { listState, renamed, read };
}
