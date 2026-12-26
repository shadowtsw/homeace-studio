import { computed, onScopeDispose, ref, watch, type Ref } from "vue";

import { useFlowFoldsStore } from "@/stores/flowFoldsStore";
import type { FlowChange } from "@/types/editor";
import { remapFoldedAfter } from "@/utils/flow/foldRemoved";
import { landingListOf } from "@/utils/flow/foldState";

/** How long a drag rests on a folded block before it opens (dummy 88: 0.7 s). */
export const FOLD_DWELL_MS = 700;

/** The attribute a folded block's head carries, so a drag over it can open it. */
export const FOLDED_HEAD_ATTRIBUTE = "data-folded-block";

type UseFlowFoldsOptions = {
  /** The open entry's key: an automation's or script's entity, or a blueprint view's own key. */
  flowId: Readonly<Ref<string>>;
  /**
   * What the blocks carry before their place in their id on the page (a place's steps,
   * `laneIdPrefix`): kept and changed by the place alone, so the folds stay after a reload
   * (review 16.12., finding 10).
   */
  idPrefix?: string;
};

/**
 * Folding the blocks of one flow (0.17.0, Fund 16): which are folded, kept per entry on this
 * device; the user's own changes take the state along. What the app opens by itself (a shown run,
 * `useRunFolds`; a place of a blueprint, `useFlowSection`) is open for the view only and lies
 * beside it in the store: it stays open until the user folds it or leaves the page, and what the
 * user folded stays kept (0.17.1, Fund 46). Also the one place that opens a folded block while
 * something is dragged over it (F2): every drag onto a flow calls `dwellOver` with the element
 * under the pointer and `endDwell` when it leaves or drops.
 */
export function useFlowFolds({ flowId, idPrefix = "" }: UseFlowFoldsOptions) {
  const store = useFlowFoldsStore();
  /** From the store, so "Rückgängig" of a deleted block folds it again from there (0.17.1). */
  const folded = computed<ReadonlySet<string>>(() => store.foldedOf(flowId.value));
  /** Folded blocks the app opened for the view. */
  const opened = computed<ReadonlySet<string>>(() => store.openedOf(flowId.value));

  // Another entry: a drag resting on a block of the old one ends
  watch(flowId, () => endDwell(), { flush: "sync" });

  function keep(next: ReadonlySet<string>): void {
    store.setFolded({ flowId: flowId.value, places: next });
  }

  /** A block's place from its id on the page. */
  const placeOf = (id: string): string =>
    idPrefix !== "" && id.startsWith(idPrefix) ? id.slice(idPrefix.length) : id;

  const isPlaceFolded = (place: string): boolean =>
    folded.value.has(place) && !opened.value.has(place);
  const isFolded = (id: string): boolean => isPlaceFolded(placeOf(id));

  function toggle(blockId: string): void {
    const place = placeOf(blockId);
    if (isPlaceFolded(place)) {
      unfold([place]);
      return;
    }
    // Open for the view only: folding it ends that, the kept state is folded already
    if (opened.value.has(place)) {
      store.setOpened({
        flowId: flowId.value,
        places: [...opened.value].filter((open) => open !== place),
      });
    }
    if (!folded.value.has(place)) keep(new Set([...folded.value, place]));
  }

  function unfold(ids: string[]): void {
    const next = new Set(folded.value);
    const isChanged = ids.map((id) => next.delete(id)).some(Boolean);
    if (isChanged) keep(next);
  }

  /**
   * Keeps the folded blocks with the change the user just made (moved, duplicated, removed). A new
   * block never lands out of sight: the blocks around its list open ("Wohin genau?" offers the
   * branches of a folded block too).
   */
  function follow(change: FlowChange): void {
    if (opened.value.size > 0) {
      const places = remapFoldedAfter({ ids: opened.value, change });
      store.setOpened({ flowId: flowId.value, places });
    }
    if (folded.value.size === 0) return;
    const next = remapFoldedAfter({ ids: folded.value, change });
    // A new or moved block: the blocks around its list open, unless they stand open for the view
    const landing = landingListOf(change);
    if (landing) {
      const list = `${landing.join(".")}.`;
      for (const id of next) {
        if (list.startsWith(`${id}.`) && !opened.value.has(id)) next.delete(id);
      }
    }
    const isSame = next.size === folded.value.size && [...next].every((id) => folded.value.has(id));
    if (!isSame) keep(next);
  }

  // #region F2: resting on a folded block while dragging opens it, and it stays open
  /** The folded block a drag rests on; its head shows that it is about to open. */
  const dwellId = ref<string | null>(null);
  let dwellTimer: ReturnType<typeof setTimeout> | null = null;

  function endDwell(): void {
    if (dwellTimer !== null) clearTimeout(dwellTimer);
    dwellTimer = null;
    dwellId.value = null;
  }

  /** Call on every move of a drag over the flow with the element under the pointer. */
  function dwellOver(element: Element | null): void {
    const head = element?.closest<HTMLElement>(`[${FOLDED_HEAD_ATTRIBUTE}]`) ?? null;
    const id = head?.getAttribute(FOLDED_HEAD_ATTRIBUTE) ?? null;
    if (id === dwellId.value) return;
    endDwell();
    if (id === null || !isFolded(id)) return;

    dwellId.value = id;
    dwellTimer = setTimeout(() => {
      dwellTimer = null;
      dwellId.value = null;
      unfold([placeOf(id)]);
    }, FOLD_DWELL_MS);
  }

  // #endregion F2: resting on a folded block while dragging opens it, and it stays open

  onScopeDispose(endDwell);

  return {
    flowId,
    folded,
    isFolded,
    toggle,
    unfold,
    follow,
    dwellId,
    dwellOver,
    endDwell,
  };
}

export type FlowFolds = ReturnType<typeof useFlowFolds>;
