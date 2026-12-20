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
import { shortName } from "@/utils/shortName";

import { useFlowFoldsStore, type FoldsInside } from "./flowFoldsStore";
import { useToastStore } from "./toastStore";

/** One "„…“ gelöscht" with "Rückgängig" in sight. */
type Offer = {
  flowId: string;
  /** Where it belongs now; null once its surroundings are gone. */
  part: RemovedPart | null;
  /** The flow after the last change; see `PutBack`. */
  expected: unknown;
  folds: FoldsInside;
  putBack: PutBack;
  idPrefix: string;
  text: string;
  toastId: number;
  /** Its removal is on its way to HA (`send`): it counts, also once its message went. */
  isSending?: boolean;
};

/** What was deleted in a flow on its way to HA; exactly one of the two is called. */
export type SentOffers = { saved: () => void; failed: () => void };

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
 * option or "Sonst" gives the message "„Option 2“ gelöscht" with "Rückgängig". The part's place
 * follows the changes made while the message stands, so it goes back to its old place and nothing
 * done since is lost. Where that does not go cleanly, nothing changes and the message says so.
 *
 * Lives in a store, so it works after another tab or entry was opened. The offers of a flow end when
 * HA has saved what was deleted (`send`), or the flow is thrown away or gone (`drop`).
 */
export const useFlowUndoStore = defineStore("flowUndo", () => {
  const toasts = useToastStore();
  const folds = useFlowFoldsStore();
  /** In the order their places have in the flow where two lie at one index (see `behind`). */
  let offers: Offer[] = [];

  const isShown = (offer: Offer): boolean =>
    toasts.toasts.some((toast) => toast.id === offer.toastId);

  function changed({ flowId, change, now, putBack, note, idPrefix = "" }: FlowChanged): void {
    offers = offers.filter((offer) => offer.isSending || isShown(offer));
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
      text: [deletedText(change), note].filter(Boolean).join(". "),
      toastId: -1,
    };
    announce(offer);
    offers.splice(at, 0, offer);
  }

  function announce(offer: Offer): void {
    offer.toastId = toasts.show({ text: offer.text, undo: () => takeBack(offer) });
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
    const done = offer.putBack(offer);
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

  /** The offers of a flow and of its places. */
  const offersOf = (flowId: string): Offer[] =>
    offers.filter((offer) => offer.flowId === flowId || offer.flowId.startsWith(`${flowId}#`));

  function end(ended: Offer[]): void {
    ended.forEach((offer) => toasts.dismiss(offer.toastId));
    offers = offers.filter((offer) => !ended.includes(offer));
  }

  /** The flow was thrown away or is gone: nothing is left to take back. */
  const drop = (flowId: string): void => end(offersOf(flowId));

  /**
   * The flow goes to HA. "Rückgängig" of what was deleted so far ends once HA has saved it, not
   * before (0.17.1, counter-review finding 5): refused, it is there again, also when its message
   * went while HA took its time. Taken back meanwhile, the part is the next change. What is deleted
   * from now on is not part of this save and keeps its "Rückgängig".
   */
  function send(flowId: string): SentOffers {
    const sent = offersOf(flowId).filter(isShown);
    sent.forEach((offer) => (offer.isSending = true));
    return {
      saved: () => end(sent),
      failed: () => {
        for (const offer of sent.filter((item) => offers.includes(item))) {
          offer.isSending = false;
          if (!isShown(offer)) announce(offer);
        }
      },
    };
  }

  return { changed, drop, send };
});

/** "„Licht Küche“ gelöscht", as after deleting an entry; without a name only "Gelöscht". */
function deletedText(change: FlowChange): string {
  const name = "name" in change && change.name ? shortName(change.name) : "";
  return name ? i18n.global.t("toast.deleted", { name }) : i18n.global.t("flow.undo.deleted");
}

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
