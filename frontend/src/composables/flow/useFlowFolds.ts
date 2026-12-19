import { computed, onScopeDispose, ref, watch, type Ref } from "vue";

import { useFlowFoldsStore } from "@/stores/flowFoldsStore";
import type { DisplayBlock, DisplayFlow, FlowChange } from "@/types/editor";
import { remapFoldedAfter } from "@/utils/flow/foldRemoved";
import { blocksAround, foldedReachedBy, landingListOf } from "@/utils/flow/foldState";
import type { BlockRunState, BlockRunStatus } from "@/utils/runs/runStates";

/** What the run did with a block, not skipped or not reached: a folded block around it opens. */
const RAN: ReadonlySet<BlockRunStatus> = new Set([
  "fired",
  "passed",
  "failed",
  "done",
  "error",
  "running",
  "interrupted",
]);

/** How long a drag rests on a folded block before it opens (dummy 88: 0.7 s). */
export const FOLD_DWELL_MS = 700;

/** The attribute a folded block's head carries, so a drag over it can open it. */
export const FOLDED_HEAD_ATTRIBUTE = "data-folded-block";

type UseFlowFoldsOptions = {
  /** The open entry's key: an automation's or script's entity, or a blueprint view's own key. */
  flowId: Readonly<Ref<string>>;
  flow: Readonly<Ref<DisplayFlow | null>>;
  /** A run shown on the blocks ("Im Ablauf zeigen"): the folded blocks it reaches open. */
  runStates?: Readonly<Ref<ReadonlyMap<string, BlockRunState> | null | undefined>>;
  /**
   * The block a page points at (the marked place of a blueprint's ingredient): the folded blocks
   * around it are open while it is shown.
   */
  showBlock?: Readonly<Ref<string | null | undefined>>;
  /**
   * What the blocks carry before their place in their id on the page (a place's steps,
   * `laneIdPrefix`): kept and changed by the place alone, so the folds stay after a reload
   * (review 16.12., finding 10).
   */
  idPrefix?: string;
};

const sectionsOf = (flow: DisplayFlow | null): DisplayBlock[] =>
  flow ? [...flow.triggers, ...flow.conditions, ...flow.actions] : [];

/**
 * Folding the blocks of one flow (0.17.0, Fund 16): which are folded, kept per entry on this
 * device; the user's own changes take the state along. A shown run opens the folded blocks it
 * reached for the view only: what the user folded stays folded (Leitstand 14.12.). The same goes
 * for the block a page points at (`showBlock`, Fund 25): the blocks around it are open while it is
 * shown, then folded again as kept. Also the one place that opens a folded block while something
 * is dragged over it (F2): every drag onto a flow calls `dwellOver` with the element under the
 * pointer and `endDwell` when it leaves or drops.
 */
export function useFlowFolds({
  flowId,
  flow,
  runStates,
  showBlock,
  idPrefix = "",
}: UseFlowFoldsOptions) {
  const store = useFlowFoldsStore();
  /** From the store, so "Rückgängig" of a deleted block folds it again from there (0.17.1). */
  const folded = computed<ReadonlySet<string>>(() => store.foldedOf(flowId.value));
  /** Folded blocks a shown run opened for the view only; never kept. */
  const openForRun = ref<ReadonlySet<string>>(new Set());
  /** Folded blocks around the shown block, open for the view only; never kept. */
  const openForPlace = ref<ReadonlySet<string>>(new Set());
  const isOpenForView = (id: string): boolean =>
    openForRun.value.has(id) || openForPlace.value.has(id);

  // Another entry: its own folded blocks
  // At once, so nothing of the old entry is shown or kept for the new one
  watch(
    flowId,
    () => {
      endDwell();
      openForRun.value = new Set();
      openForPlace.value = new Set();
    },
    { flush: "sync" },
  );

  function keep(next: ReadonlySet<string>): void {
    store.setFolded({ flowId: flowId.value, places: next });
  }

  /** A block's place from its id on the page. */
  const placeOf = (id: string): string =>
    idPrefix !== "" && id.startsWith(idPrefix) ? id.slice(idPrefix.length) : id;

  const isFolded = (id: string): boolean => {
    const place = placeOf(id);
    return folded.value.has(place) && !isOpenForView(place);
  };

  function toggle(blockId: string): void {
    const id = placeOf(blockId);
    // Open for the view only: folding it again just ends that view, the kept state is folded already
    if (isOpenForView(id)) {
      openForRun.value = new Set([...openForRun.value].filter((open) => open !== id));
      openForPlace.value = new Set([...openForPlace.value].filter((open) => open !== id));
      return;
    }
    const next = new Set(folded.value);
    if (!next.delete(id)) next.add(id);
    keep(next);
  }

  function unfold(ids: string[]): void {
    const next = new Set(folded.value);
    const isChanged = ids.map((id) => next.delete(id)).some(Boolean);
    if (isChanged) keep(next);
  }

  /** A block and every block around it open, so the block is in sight (a new one, a moved one). */
  function reveal(id: string): void {
    unfold([id, ...blocksAround({ blocks: sectionsOf(flow.value), id })]);
  }

  /**
   * Keeps the folded blocks with the change the user just made (moved, duplicated, removed). A new
   * block never lands out of sight: the blocks around its list open ("Wohin genau?" offers the
   * branches of a folded block too).
   */
  function follow(change: FlowChange): void {
    if (openForRun.value.size > 0) {
      openForRun.value = remapFoldedAfter({ ids: openForRun.value, change });
    }
    if (openForPlace.value.size > 0) {
      openForPlace.value = remapFoldedAfter({ ids: openForPlace.value, change });
    }
    if (folded.value.size === 0) return;
    const next = remapFoldedAfter({ ids: folded.value, change });
    // A new or moved block: the blocks around its list open
    const landing = landingListOf(change);
    if (landing) {
      const list = `${landing.join(".")}.`;
      for (const id of next) if (list.startsWith(`${id}.`)) next.delete(id);
    }
    const isSame = next.size === folded.value.size && [...next].every((id) => folded.value.has(id));
    if (!isSame) keep(next);
  }

  // A run shown on the flow opens the folded blocks it reaches, for the view only; without a run
  // shown they are folded again as kept
  watch(
    () => runStates?.value,
    (states) => {
      if (!states || folded.value.size === 0) {
        if (openForRun.value.size > 0) openForRun.value = new Set();
        return;
      }
      const reached = foldedReachedBy({
        blocks: sectionsOf(flow.value),
        folded: folded.value,
        ran: (id) => RAN.has(states.get(id)?.status ?? "notReached"),
      });
      openForRun.value = new Set(reached);
    },
    { immediate: true },
  );

  // The block a page points at: the folded blocks around it open, for the view only. At once, so
  // the page can scroll to the block as soon as it has set it. Another block or none: they are
  // folded again as kept.
  watch(
    () => showBlock?.value ?? null,
    (id) => {
      const around = id ? blocksAround({ blocks: sectionsOf(flow.value), id }) : [];
      openForPlace.value = new Set(around.filter((block) => folded.value.has(block)));
    },
    { immediate: true, flush: "sync" },
  );

  // ---- F2: resting on a folded block while dragging opens it, and it stays open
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

  onScopeDispose(endDwell);

  return {
    flowId,
    folded,
    isFolded,
    toggle,
    unfold,
    reveal,
    follow,
    dwellId,
    dwellOver,
    endDwell,
  };
}

export type FlowFolds = ReturnType<typeof useFlowFolds>;
