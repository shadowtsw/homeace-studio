import type { Ref } from "vue";

import type { FlowChange } from "@/types/editor";

import { useBlockDescription } from "./useBlockDescription";
import { useFlowFolds } from "./useFlowFolds";

/**
 * Where the changes of one flow go out: the folded blocks (0.17.0, Fund 16, kept per entry) follow
 * every change, and the description typed in a block's head (Fund 17) is sent through the same way.
 */
export function useFlowChanges({
  flowId,
  send,
}: {
  flowId: Ref<string>;
  /** Hands one change to the flow's owner; only the draft changes, not HA. */
  send: (change: FlowChange) => void;
}) {
  const folds = useFlowFolds({ flowId });

  /** Every change of the flow goes out here, so the folded blocks go along with it. */
  function sendChange(change: FlowChange): void {
    // First: the owner keeps the folds of a deleted block for "Rückgängig" (`flowUndoStore`)
    send(change);
    folds.follow(change);
  }

  const description = useBlockDescription({ send: sendChange });

  return { folds, sendChange, description };
}
