import { computed, nextTick, ref, shallowRef, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import type { FlowFolds } from "@/composables/flow/useFlowFolds";
import type { OpenMenuOptions } from "@/composables/flow/useFlowPopover";
import type {
  BlockSection,
  ChoiceOption,
  DisplayBlock,
  DisplayFlow,
  FlowChange,
} from "@/types/editor";
import { flashElement } from "@/utils/flash";
import { dropTargets, type DropTarget } from "@/utils/flow/dropTargets";
import { shortText } from "@/utils/flow/foldState";
import { isIntoItself, isSamePlace, landedId, type BlockMove } from "@/utils/flow/moveBlock";

import type { DropSign } from "./useFlowEntityDrop";
import {
  DRAG_KIND,
  DROP_READY,
  pressToDrag,
  type Drag,
  type DropPoint,
  type DropStatus,
  type DropZone,
} from "./useDragSession";

/** The block being dragged, and the flow it belongs to: only that flow takes it. */
type DraggedBlock = { owner: symbol; block: DisplayBlock };
const dragged = shallowRef<DraggedBlock | null>(null);

/** Where the line between two blocks stands, in the window's coordinates. */
export type InsertLine = { left: number; top: number; width: number };

type FlowBlockDropOptions = {
  flow: Ref<DisplayFlow | null>;
  isEditable: Ref<boolean>;
  /** Sends the move; only the draft changes, not HA. Closes an open menu first. */
  emitChange: (change: FlowChange) => void;
  /** The flow's own menu (FlowView's popover), for "Verschieben nach …". */
  openMenu: (options: OpenMenuOptions) => void;
  /** Resting on a folded block opens it (F2), the same place as for entities from the list. */
  folds: Pick<FlowFolds, "dwellOver" | "endDwell" | "isFolded">;
  /** The name of a section's list as the flow shows it ("Dann", "Ablauf", a place's name). */
  sectionTitle: (section: BlockSection) => string;
};

/** A section's list a block of the wrong kind refuses with, by the block's and the list's kind. */
const WHY_KIND: Record<BlockSection, Partial<Record<BlockSection, string>>> = {
  action: { condition: "flow.move.why.actionCondition", trigger: "flow.move.why.actionTrigger" },
  condition: {
    action: "flow.move.why.conditionAction",
    trigger: "flow.move.why.conditionTrigger",
  },
  trigger: { condition: "flow.move.why.trigger", action: "flow.move.why.trigger" },
};

/** The moved block's place, for a `moveTo`. */
const placeOf = (block: DisplayBlock): BlockMove["from"] => ({
  listPath: block.position.listPath,
  index: block.position.index,
});

/**
 * Moving the blocks of a flow (0.17.0, Fund 14, dummy 89): a block is grabbed at its head and
 * dropped into a list of its own kind in the same flow, at the line between two blocks. Lists of
 * that kind light up from the start, the one under the pointer solid; the sign at the pointer
 * says where it goes or, in grey, why not (another kind, into itself, already there). The same
 * lists are offered without dragging by "Verschieben nach …" of the block menu (phones, keyboard).
 */
export function useFlowBlockDrop(options: FlowBlockDropOptions) {
  const { flow, isEditable, emitChange, openMenu, folds, sectionTitle } = options;
  const { t } = useI18n();
  /** This flow: a block of another flow (another place of a blueprint) never lands here. */
  const owner = Symbol("flow");

  const mine = computed(() =>
    dragged.value?.owner === owner && isEditable.value ? dragged.value.block : null,
  );
  /** The block that is being dragged out of this flow: it stays pale at its place. */
  const liftedId = computed(() => mine.value?.id ?? null);

  const targets = computed(() => (flow.value ? dropTargets(flow.value) : []));
  const targetOf = (key: string | null | undefined): DropTarget | undefined =>
    targets.value.find((target) => target.key === key);

  const moveOf = (block: DisplayBlock, target: DropTarget, index: number): BlockMove => ({
    from: placeOf(block),
    to: { listPath: target.listPath, index },
  });
  const isInSelf = (block: DisplayBlock, target: DropTarget): boolean =>
    isIntoItself(moveOf(block, target, 0));
  const fits = (block: DisplayBlock, target: DropTarget): boolean =>
    target.section === block.section && !isInSelf(block, target);

  /** The list under the pointer, solid; the line where the block would go. */
  const hoverKey = ref<string | null>(null);
  const chipSection = ref<BlockSection | null>(null);
  const line = ref<InsertLine | null>(null);
  let pending: { target: DropTarget; index: number } | null = null;

  /** Lists of another kind than their section that take the block (a Wenn's conditions in "Dann"). */
  const openKeys = computed((): ReadonlySet<string> => {
    const block = mine.value;
    if (!block) return new Set();
    const open = targets.value.filter(
      (target) => target.section !== target.root && fits(block, target),
    );
    return new Set(open.map((target) => target.key));
  });

  const whyKind = (block: DisplayBlock, list: BlockSection): string =>
    t(WHY_KIND[block.section][list] ?? "flow.drop.sign.inside");

  /** The sign of a section while a block of this flow is dragged; null otherwise. */
  function signFor(section: BlockSection): DropSign | null {
    const block = mine.value;
    if (!block) return null;

    if (section !== block.section) {
      const inside = targets.value.some(
        (target) => target.root === section && openKeys.value.has(target.key),
      );
      if (inside) return { text: t("flow.drop.sign.inside"), isOk: true, isInside: true };
      return { text: whyKind(block, section), isOk: false };
    }

    const hovered = targetOf(hoverKey.value);
    if (hovered?.root === section && hovered.branch) {
      return { text: signText(hovered), isOk: true };
    }
    return { text: t("flow.move.sign.here"), isOk: true };
  }

  function signText(target: DropTarget): string {
    if (!target.branch) return t("flow.move.sign.section", { name: sectionTitle(target.root) });
    return t("flow.move.sign.branch", {
      branch: target.branch.label,
      context: target.branch.context,
    });
  }

  function clear(): void {
    hoverKey.value = null;
    chipSection.value = null;
    line.value = null;
    pending = null;
    folds.endDwell();
  }

  /** The blocks of this list among the children of its element (a choose option shows two). */
  function blocksOf(list: HTMLElement, target: DropTarget): HTMLElement[] {
    const prefix = `${target.listPath.join(".")}.`;
    return [...list.children].filter((child): child is HTMLElement => {
      const id = child instanceof HTMLElement ? child.dataset.blockId : undefined;
      return id !== undefined && id.startsWith(prefix) && !id.slice(prefix.length).includes(".");
    });
  }

  /** The place under the pointer: before the first block whose middle is below it. */
  function indexAt({ list, target, y }: { list: HTMLElement; target: DropTarget; y: number }): {
    index: number;
    line: InsertLine;
  } {
    const blocks = blocksOf(list, target);
    const box = list.getBoundingClientRect();
    const at = blocks.findIndex((block) => {
      const own = block.getBoundingClientRect();
      return y < own.top + own.height / 2;
    });
    const index = at < 0 ? target.count : Number(blocks[at]?.dataset.blockId?.split(".").at(-1));

    let top = box.top + 2;
    const next = at < 0 ? null : blocks[at];
    const before = at < 0 ? blocks.at(-1) : blocks[at - 1];
    if (next && before) {
      top = (before.getBoundingClientRect().bottom + next.getBoundingClientRect().top) / 2;
    } else if (next) top = next.getBoundingClientRect().top - 4;
    else if (before) top = before.getBoundingClientRect().bottom + 4;

    return {
      index: Number.isFinite(index) ? index : target.count,
      line: { left: box.left, top: Math.round(top - 1.5), width: Math.max(40, box.width) },
    };
  }

  /** Grey at the pointer, with the section that speaks for it. */
  function refuse(text: string, section: BlockSection | null): DropStatus {
    hoverKey.value = null;
    line.value = null;
    pending = null;
    chipSection.value = section;
    return { text, isOk: false, isSingle: true };
  }

  function overList({
    block,
    point,
    list,
  }: {
    block: DisplayBlock;
    point: DropPoint;
    list: HTMLElement;
  }): DropStatus {
    const { dropKey, dropAlt } = list.dataset;
    const candidates = [dropKey, dropAlt]
      .map((key) => targetOf(key))
      .filter((target): target is DropTarget => target !== undefined);
    const target = candidates.find((item) => item.section === block.section);
    const root = candidates[0]?.root ?? null;
    const isOverSelf = point.element.closest(`[data-block-id="${CSS.escape(block.id)}"]`) !== null;

    // Another kind: why not, or that a dashed list inside takes it
    if (!target) {
      if (isOverSelf) return refuse(t("flow.move.why.self"), root);
      const hasOpenInside = [...list.querySelectorAll<HTMLElement>("[data-drop-key]")].some(
        (inner) => openKeys.value.has(inner.dataset.dropKey ?? ""),
      );
      const kind = candidates[0]?.section ?? root;
      if (hasOpenInside || !kind) return refuse(t("flow.drop.sign.inside"), root);
      return refuse(whyKind(block, kind), root);
    }
    if (isInSelf(block, target)) return refuse(t("flow.move.why.self"), target.root);

    const at = indexAt({ list, target, y: point.y });
    if (isSamePlace(moveOf(block, target, at.index))) {
      return refuse(t("flow.move.why.same"), target.root);
    }

    hoverKey.value = target.key;
    chipSection.value = target.root;
    line.value = at.line;
    pending = { target, index: at.index };
    return { text: signText(target), isOk: true, isSingle: true };
  }

  /** Only the blocks of this flow; everything else is FlowView's other zone. */
  const zone: DropZone = {
    ready(drag) {
      return drag.kind === DRAG_KIND.block && mine.value ? DROP_READY.ok : DROP_READY.none;
    },
    over(drag, point) {
      const block = mine.value;
      if (drag.kind !== DRAG_KIND.block || !block) {
        clear();
        return null;
      }
      // A folded block under the pointer opens after a moment, so its branches take the drop
      folds.dwellOver(point.element);

      const list = point.element.closest<HTMLElement>("[data-drop-key]");
      if (list) return overList({ block, point, list });

      // The head of a section: its own sign speaks, or says in grey why not
      const sectionElement = point.element.closest<HTMLElement>("[data-drop-section]");
      const section = (sectionElement?.dataset.dropSection as BlockSection | undefined) ?? null;
      const sign = section ? signFor(section) : null;
      if (!section || !sign || sign.isOk) {
        clear();
        return null;
      }
      return refuse(sign.text, section);
    },
    leave: clear,
    drop(drag, point) {
      const block = mine.value;
      const wanted = pending;
      clear();
      if (drag.kind !== DRAG_KIND.block || !block || !wanted) return;
      move({ block, target: wanted.target, index: wanted.index, scope: point.zone });
    },
  };

  /** The move goes out; the block lands, the blocks around it open, it flashes there. */
  function move({
    block,
    target,
    index,
    scope,
  }: {
    block: DisplayBlock;
    target: DropTarget;
    index: number;
    scope: Element | null;
  }): void {
    const change: FlowChange = { type: "moveTo", ...moveOf(block, target, index) };
    const id = landedId(change);
    if (!id || isSamePlace(change)) return;
    emitChange(change);

    void nextTick(() => {
      const landed = (scope ?? document).querySelector<HTMLElement>(
        `[data-block-id="${CSS.escape(id)}"]`,
      );
      landed?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      flashElement(landed);
    });
  }

  /** Call on a block head's pointerdown: after 10 px the block is dragged. */
  function press({
    event,
    block,
    name,
  }: {
    event: PointerEvent;
    block: DisplayBlock;
    name?: string;
  }): void {
    if (!isEditable.value) return;
    pressToDrag(event, (): Drag | null => {
      if (!isEditable.value) return null;
      dragged.value = { owner, block };
      return {
        kind: DRAG_KIND.block,
        id: block.id,
        ids: [block.id],
        look: { icon: null, fallback: block.icon, tone: "", name: name ?? shortText(block) },
        onEnd: () => {
          if (dragged.value?.owner === owner) dragged.value = null;
          clear();
        },
      };
    });
  }

  /**
   * "Verschieben nach …" (F1): every list of the block's kind, the block goes to its end. Its own
   * list and lists inside it are grey with the reason; a folded block's lists say they open.
   */
  function openMoveMenu({ block, anchor }: { block: DisplayBlock; anchor: HTMLElement }): void {
    const own = block.position.listPath.join(".");
    const lists = targets.value.filter((target) => target.section === block.section);
    const options: ChoiceOption[] = lists.map((target, index) => {
      const isOwn = target.listPath.join(".") === own;
      const isSelf = isInSelf(block, target);
      const foldedOwner = target.depth > 0 && isInsideFolded(target);
      let sub = target.branch ? target.branch.context : t("flow.move.section");
      if (foldedOwner) sub = t("flow.move.folded", { context: sub });
      if (isOwn) sub = t("flow.move.here");
      if (isSelf) sub = t("flow.move.inSelf");
      return {
        value: String(index),
        // Like "Wohin genau?": a branch by its name, its condition below
        label: target.branch
          ? t("flow.drop.inBranch", { branch: target.branch.label })
          : sectionTitle(target.root),
        sub,
        isSubPlain: true,
        icon: target.branch ? "mdi-subdirectory-arrow-right" : "mdi-arrow-collapse-down",
        ...(index === 0 ? { heading: t("flow.move.atEnd") } : {}),
        ...(isOwn || isSelf ? { isDisabled: true } : {}),
      };
    });

    openMenu({
      title: t("flow.move.title", { name: shortText(block) }),
      options,
      anchor,
      onPick: (value) => {
        const target = lists[Number(value)];
        if (!target || target.listPath.join(".") === own || isInSelf(block, target)) return;
        move({ block, target, index: target.count, scope: anchor.closest("[data-drop-zone]") });
      },
    });
  }

  /** The list lies in a folded block (it shows once the block opens). */
  function isInsideFolded(target: DropTarget): boolean {
    const parts = target.listPath.map(String);
    for (let end = parts.length - 1; end > 0; end -= 1) {
      if (folds.isFolded(parts.slice(0, end).join("."))) return true;
    }
    return false;
  }

  return { zone, signFor, hoverKey, chipSection, openKeys, liftedId, line, press, openMoveMenu };
}

export type FlowBlockDrop = ReturnType<typeof useFlowBlockDrop>;
