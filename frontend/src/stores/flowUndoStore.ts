import { defineStore } from "pinia";
import { nextTick } from "vue";

import { i18n } from "@/i18n";
import type { ConfigPath, FlowChange } from "@/types/editor";
import { flashElement } from "@/utils/flash";
import type { PutBack } from "@/utils/flow/putBack";
import {
  followPart,
  putBackChange,
  removedPartOf,
  type RemovedPart,
} from "@/utils/flow/removedPart";

import { useFlowFoldsStore, type FoldsInside } from "./flowFoldsStore";
import { useToastStore } from "./toastStore";

/** One "Gelöscht" with "Rückgängig" in sight. */
type Offer = {
  flowId: string;
  /** Where it belongs now; null once its surroundings are gone. */
  part: RemovedPart | null;
  /** The flow after the last change; see `PutBack`. */
  expected: unknown;
  folds: FoldsInside;
  putBack: PutBack;
  idPrefix: string;
  toastId: number;
};

type FlowChanged = {
  /** The key the flow's folded blocks are kept under, too. */
  flowId: string;
  change: FlowChange;
  /** The flow afterwards, for owners that compare it (`configPutBack`). */
  now?: unknown;
  /** How a removed part comes back; used only when the change removes one. */
  putBack: PutBack;
  /** What went along, said in the message (an own blueprint: ingredients). */
  note?: string;
  /** What block ids carry on the page (`laneIdPrefix`). */
  idPrefix?: string;
};

/**
 * "Rückgängig" after "Löschen" in a flow (0.17.1): the flow editor, an own blueprint and a place for
 * own steps tell every change (`changed`, before the folded blocks follow it); a removed block,
 * option or "Sonst" gives the message "Gelöscht" with "Rückgängig". The part's place follows the
 * changes made while the message stands, so it goes back to its old place and nothing done since is
 * lost. Where that does not go cleanly, nothing changes and the message says so.
 *
 * Lives in a store, so it works after another tab or entry was opened. The offers of a flow end when
 * it is saved, thrown away or gone (`drop`).
 */
export const useFlowUndoStore = defineStore("flowUndo", () => {
  const toasts = useToastStore();
  const folds = useFlowFoldsStore();
  /** In the order their places have in the flow where two lie at one index (see `behind`). */
  let offers: Offer[] = [];

  const isShown = (offer: Offer): boolean =>
    toasts.toasts.some((toast) => toast.id === offer.toastId);

  function changed({ flowId, change, now, putBack, note, idPrefix = "" }: FlowChanged): void {
    offers = offers.filter(isShown);
    const part = removedPartOf(change);
    const at = part ? placeFor({ flowId, part }) : 0;
    follow({ flowId, change, now });
    if (!part) return;

    const offer: Offer = {
      flowId,
      part,
      expected: now,
      folds: folds.insideOf({ flowId, path: part.path }),
      putBack,
      idPrefix,
      toastId: -1,
    };
    offer.toastId = toasts.show({
      text: [i18n.global.t("flow.undo.deleted"), note].filter(Boolean).join(". "),
      undo: () => takeBack(offer),
    });
    offers.splice(at, 0, offer);
  }

  /** Behind the offers whose gap lies before the part, so gaps at one index keep their order. */
  function placeFor({ flowId, part }: { flowId: string; part: RemovedPart }): number {
    const list = listOf(part);
    const isBefore = (offer: Offer): boolean =>
      offer.flowId === flowId &&
      offer.part !== null &&
      listOf(offer.part) === list &&
      Number(offer.part.path.at(-1)) <= Number(part.path.at(-1));
    const last = offers.map(isBefore).lastIndexOf(true);
    if (last !== -1) return last + 1;
    const first = offers.findIndex(
      (offer) => offer.flowId === flowId && offer.part !== null && listOf(offer.part) === list,
    );
    return first === -1 ? offers.length : first;
  }

  /** The places of the other offers of the flow after a change. */
  function follow({
    flowId,
    change,
    now,
    from = -1,
  }: {
    flowId: string;
    change: FlowChange;
    now: unknown;
    /** "Rückgängig": the place in `offers` of what goes back. */
    from?: number;
  }): void {
    offers.forEach((offer, index) => {
      if (offer.flowId !== flowId) return;
      offer.expected = now;
      const isBehind = from !== -1 && index >= from;
      offer.part = offer.part && followPart({ part: offer.part, change, isBehind });
    });
  }

  function takeBack(offer: Offer): void {
    const from = offers.indexOf(offer);
    if (from === -1) return;
    offers.splice(from, 1);
    const done = offer.putBack({ part: offer.part, expected: offer.expected });
    if (!done) {
      toasts.show({ text: i18n.global.t("flow.undo.tooLate"), tone: "error" });
      return;
    }
    const { flowId } = offer;
    const change = putBackChange(done.part, null);
    follow({ flowId, change, now: done.now, from });
    folds.putBack({ flowId, change, path: done.part.path, inside: offer.folds });
    toasts.show({ text: i18n.global.t("toast.undone") });
    void nextTick(() => show({ ...offer, path: done.part.path }));
  }

  /** The flow was saved, thrown away or is gone, with its places: nothing is left to take back. */
  function drop(flowId: string): void {
    const isOf = (offer: Offer): boolean =>
      offer.flowId === flowId || offer.flowId.startsWith(`${flowId}#`);
    offers.filter(isOf).forEach((offer) => toasts.dismiss(offer.toastId));
    offers = offers.filter((offer) => !isOf(offer));
  }

  return { changed, drop };
});

const listOf = ({ kind, path }: RemovedPart): string =>
  kind === "item" ? path.slice(0, -1).join(".") : "";

/**
 * What came back lights up, if its flow is in sight: the block, else the nearest one around it (an
 * option has no block of its own, a folded block hides what is inside).
 */
function show({
  flowId,
  idPrefix,
  path,
}: {
  flowId: string;
  idPrefix: string;
  path: ConfigPath;
}): void {
  // A place's own steps stand in the flow around them
  const pageId = idPrefix === "" ? flowId : flowId.slice(0, flowId.lastIndexOf("#"));
  const page = document.querySelector(`[data-flow-id="${CSS.escape(pageId)}"]`);
  for (let end = path.length; page && end > 0; end -= 1) {
    const id = idPrefix + path.slice(0, end).join(".");
    const block = page.querySelector(`[data-block-id="${CSS.escape(id)}"]`);
    if (!block) continue;
    block.scrollIntoView({ block: "nearest", behavior: "smooth" });
    flashElement(block);
    return;
  }
}
