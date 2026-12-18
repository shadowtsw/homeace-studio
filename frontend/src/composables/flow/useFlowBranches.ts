import { nextTick, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import type { OpenMenuOptions } from "@/composables/flow/useFlowPopover";
import type {
  BranchAdd,
  BranchPlace,
  ChoiceOption,
  DisplayBlock,
  DisplayBranch,
  FlowChange,
} from "@/types/editor";
import { flashElement } from "@/utils/flash";

/** The lines of a branch's menu. */
const BRANCH_ACTION = {
  up: "up",
  down: "down",
  duplicate: "duplicate",
  remove: "remove",
} as const;

/** A new option of "Auswählen": no condition yet, nothing to do yet, as HA's editor adds one. */
const newOption = (): Record<string, unknown> => ({ conditions: [], sequence: [] });

type FlowBranchesOptions = {
  openMenu: (options: OpenMenuOptions) => void;
  /** Sends one change to the flow (closes the menu first); only the draft changes, not HA. */
  emitChange: (change: FlowChange | null) => void;
  /** What else goes with a removed part (an own blueprint: its ingredients); null for nothing. */
  removeNote?: Ref<((part: { id: string }) => string | null) | undefined>;
  /** The id a block has on the page, where it differs from its id in the flow (a lane's steps). */
  blockId?: (id: string) => string;
};

/** Every block inside a branch, at any depth. */
function countInside(blocks: DisplayBlock[]): number {
  return blocks.reduce(
    (sum, block) => sum + 1 + block.branches.reduce((inner, b) => inner + countInside(b.blocks), 0),
    0,
  );
}

/** The config path of a branch as an id ("actions.0.choose.1", "actions.0.default"). */
function idOf(place: BranchPlace): string {
  const path = place.kind === "option" ? [...place.listPath, place.index] : place.path;
  return path.join(".");
}

/** The change that takes a branch out: an option leaves its list, "Sonst" loses its key. */
function removalOf(place: BranchPlace): FlowChange {
  return place.kind === "option"
    ? { type: "remove", listPath: place.listPath, index: place.index }
    : { type: "set", path: place.path, value: undefined };
}

/**
 * The branches of "Auswählen" and "Wenn / Dann" (0.17.0, Fund 39): "+ Option N" and "+ Sonst" add
 * one, the ⋮ at a branch's head moves, copies or removes it. Removing works like "Löschen" of a
 * block: no question, the menu line says beforehand what goes with it, "Verwerfen" brings it back.
 * The last option stays (greyed out with its reason): without one, "Auswählen" picks nothing.
 */
export function useFlowBranches({
  openMenu,
  emitChange,
  removeNote,
  blockId,
}: FlowBranchesOptions) {
  const { t } = useI18n();
  const pageId = blockId ?? ((id: string): string => id);

  /** "+ Option 3" / "+ Sonst": the new branch appears and flashes, nothing in it yet. */
  function addBranch({ block, add }: { block: DisplayBlock; add: BranchAdd }): void {
    emitChange(
      add.kind === "option"
        ? { type: "insert", listPath: add.listPath, item: newOption() }
        : { type: "set", path: add.path, value: [] },
    );
    void nextTick(() => {
      const element = document.querySelector<HTMLElement>(
        `[data-block-id="${CSS.escape(pageId(block.id))}"] > [data-branch-new="${add.kind}"]`,
      );
      element?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      flashElement(element);
    });
  }

  /** "Löschen" says what goes with it: the blocks inside, and what an own blueprint loses. */
  function removeLine(place: BranchPlace, branch: DisplayBranch): Partial<ChoiceOption> {
    if (place.kind === "option" && place.count === 1) {
      return { isDisabled: true, sub: t("flow.branch.removeLast"), isSubPlain: true };
    }
    const inside = countInside(branch.blocks);
    const lines = [
      inside > 0 ? t("flow.branch.removeWith", { count: inside }, inside) : null,
      removeNote?.value?.({ id: idOf(place) }) ?? null,
    ].filter((line) => line !== null);
    return {
      isDanger: true,
      ...(lines.length > 0 ? { sub: lines.join(" "), isSubPlain: true } : {}),
    };
  }

  /** Nach oben / Nach unten / Duplizieren for an option, Löschen for an option and "Sonst". */
  function openBranchMenu({
    branch,
    anchor,
  }: {
    block: DisplayBlock;
    branch: DisplayBranch;
    anchor: HTMLElement;
  }): void {
    const place = branch.place;
    if (!place) return;
    const options: ChoiceOption[] = [];
    if (place.kind === "option") {
      if (place.index > 0) {
        options.push({ value: BRANCH_ACTION.up, label: t("flow.block.up"), icon: "mdi-arrow-up" });
      }
      if (place.index < place.count - 1) {
        const label = t("flow.block.down");
        options.push({ value: BRANCH_ACTION.down, label, icon: "mdi-arrow-down" });
      }
      const label = t("flow.block.duplicate");
      options.push({ value: BRANCH_ACTION.duplicate, label, icon: "mdi-content-copy" });
    }
    options.push({
      value: BRANCH_ACTION.remove,
      label: t("flow.block.remove"),
      icon: "mdi-delete-outline",
      ...removeLine(place, branch),
    });

    openMenu({
      title: branch.label,
      options,
      anchor,
      onPick: (value) => emitChange(changeOf(place, value)),
    });
  }

  function changeOf(place: BranchPlace, value: string): FlowChange | null {
    if (value === BRANCH_ACTION.remove) return removalOf(place);
    if (place.kind !== "option") return null;
    const { listPath, index } = place;
    if (value === BRANCH_ACTION.up) return { type: "move", listPath, from: index, to: index - 1 };
    if (value === BRANCH_ACTION.down) return { type: "move", listPath, from: index, to: index + 1 };
    if (value === BRANCH_ACTION.duplicate) return { type: "duplicate", listPath, index };
    return null;
  }

  return { addBranch, openBranchMenu };
}

export type FlowBranches = ReturnType<typeof useFlowBranches>;
