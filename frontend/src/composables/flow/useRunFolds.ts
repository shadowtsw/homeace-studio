import { watch } from "vue";

import { useFlowFoldsStore } from "@/stores/flowFoldsStore";
import type { DisplayFlow } from "@/types/editor";
import { foldedReachedBy } from "@/utils/flow/foldState";
import { topBlocksOf } from "@/utils/flow/topBlocks";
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

type UseRunFoldsOptions = {
  flowId: () => string;
  flow: () => DisplayFlow | null;
  /** Which "Im Ablauf zeigen" it is (`tracesStore.showings`). */
  showing: () => number;
  /** The run came back with its tab (`tracesStore.isShownAgain`). */
  isShownAgain?: () => boolean;
  /** What the shown run did with each block; null without a run, or while the flow loads. */
  states: () => ReadonlyMap<string, BlockRunState> | null;
};

/**
 * A run shown on the flow ("Im Ablauf zeigen") opens the folded blocks it reached, for the view
 * only; they stay open when it is hidden or another run is shown (0.17.1, Fund 46).
 *
 * The states are worked out anew with every change of the flow and every step of a running run, and
 * when the tab comes back. Only a block the run reaches newly opens then: one it had reached before
 * is either open already, or the user folded it. The comparison goes by the places the run itself
 * names (HA's trace), so moving blocks around does not make a block look newly reached.
 *
 * A run that comes back with its tab opens nothing it had reached by then: the user saw it before,
 * and the flow is folded as the user had it.
 */
export function useRunFolds({
  flowId,
  flow,
  showing,
  isShownAgain = () => false,
  states,
}: UseRunFoldsOptions): void {
  const store = useFlowFoldsStore();

  watch(
    [states, showing, flowId],
    ([now, number, id]) => {
      if (!now) return;
      const ran = new Set([...now].filter(([, { status }]) => RAN.has(status)).map(([key]) => key));
      const noted = store.reachedBefore({ flowId: id, showing: number });
      const before = noted.size === 0 && isShownAgain() ? ran : noted;
      const reachedBy = (reached: ReadonlySet<string>): string[] =>
        foldedReachedBy({
          blocks: topBlocksOf(flow()),
          folded: store.foldedOf(id),
          ran: (key) => reached.has(key),
        });

      const known = new Set(reachedBy(before));
      store.openForView({
        flowId: id,
        places: reachedBy(ran).filter((place) => !known.has(place)),
      });
      store.noteReached({ flowId: id, showing: number, reached: ran });
    },
    { immediate: true },
  );
}
