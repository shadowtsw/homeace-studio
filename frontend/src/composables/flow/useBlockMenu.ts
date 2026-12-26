import type { Ref } from "vue";
import { useI18n } from "vue-i18n";

import type { ChoiceOption, DisplayBlock } from "@/types/editor";
import { BLOCK_ACTION } from "@/utils/flow/blockMenu";
import { describeLockOf, toggleLockOf, type MenuLock } from "@/utils/flow/lockedParts";

import type { BlockExtras } from "./useFlowPopover";
import { useKeptTexts } from "./useKeptTexts";

export type UseBlockMenuOptions = {
  /** "Beschreibung" is offered (the block's head can turn into a field). */
  canDescribe: boolean;
  /** "Verschieben nach …" is offered. */
  canMoveTo: boolean;
  /** A line under "Löschen" of a block (an own blueprint: what leaves the recipe with it). */
  removeNote?: Ref<((part: { id: string }) => string | null) | undefined>;
  /** More lines of the page; only an own blueprint has some. */
  extras?: Ref<BlockExtras | undefined>;
};

/** The lines of a block's ⋮, for `useFlowPopover`; what a pick does is decided there. */
export function useBlockMenu({ canDescribe, canMoveTo, removeNote, extras }: UseBlockMenuOptions) {
  const { t } = useI18n();
  const { lockText } = useKeptTexts();

  /** A line that cannot act now stands grey with its reason, like everywhere in the menus. */
  function lockedBy(lock: MenuLock | null): Partial<ChoiceOption> {
    if (!lock) return {};
    const isOwnBlueprint = extras?.value !== undefined;
    return { isDisabled: true, sub: lockText({ lock, isOwnBlueprint }), isSubPlain: true };
  }

  /** Up and down only where there is room; "Verschieben nach …" for phones and the keyboard. */
  function moveOptions({ position }: DisplayBlock): ChoiceOption[] {
    const { index, count } = position;
    return [
      ...(index > 0
        ? [{ value: BLOCK_ACTION.up, label: t("flow.block.up"), icon: "mdi-arrow-up" }]
        : []),
      ...(index < count - 1
        ? [{ value: BLOCK_ACTION.down, label: t("flow.block.down"), icon: "mdi-arrow-down" }]
        : []),
      ...(canMoveTo
        ? [
            {
              value: BLOCK_ACTION.moveTo,
              label: t("flow.block.moveTo"),
              icon: "mdi-file-move-outline",
            },
          ]
        : []),
    ];
  }

  /**
   * HA's own words for the block (its "Umbenennen"); not where HA takes no alias, nor on a place for
   * own steps (an alias there would make it a plain sequence).
   */
  function describeOptions(block: DisplayBlock): ChoiceOption[] {
    if (!canDescribe || block.isWithoutDescription || block.slot) return [];

    const { description } = block;
    return [
      {
        value: BLOCK_ACTION.describe,
        label: description ? t("flow.block.describeChange") : t("flow.block.describe"),
        icon: "mdi-text-short",
        sub: description
          ? t("flow.block.describeNow", { text: description })
          : t("flow.block.describeHint"),
        isSubPlain: true,
        ...lockedBy(describeLockOf(block)),
      },
    ];
  }

  /**
   * A blueprint's place for own steps is neither copied nor switched off; a list of triggers HA takes
   * only as it is.
   */
  function copyOptions(block: DisplayBlock): ChoiceOption[] {
    if (block.slot) return [];

    const duplicate = {
      value: BLOCK_ACTION.duplicate,
      label: t("flow.block.duplicate"),
      icon: "mdi-content-copy",
    };
    if (block.isAlwaysOn) return [duplicate];

    const { isDisabled } = block;
    return [
      duplicate,
      {
        value: BLOCK_ACTION.toggle,
        label: isDisabled ? t("flow.block.enable") : t("flow.block.disable"),
        icon: isDisabled ? "mdi-play-circle-outline" : "mdi-pause-circle-outline",
        ...lockedBy(toggleLockOf(block)),
      },
    ];
  }

  function removeOption(block: DisplayBlock, { hasNote = true } = {}): ChoiceOption {
    const note = hasNote ? removeNote?.value?.(block) : null;
    return {
      value: BLOCK_ACTION.remove,
      label: t("flow.block.remove"),
      icon: "mdi-delete-outline",
      isDanger: true,
      ...(note ? { sub: note, isSubPlain: true } : {}),
    };
  }

  function optionsOf(block: DisplayBlock): ChoiceOption[] {
    return [
      ...moveOptions(block),
      ...describeOptions(block),
      ...(extras?.value?.options(block) ?? []),
      ...copyOptions(block),
      removeOption(block),
    ];
  }

  /** The lines that also stand at the block's row as buttons: copy and trash (0.17.1). */
  function buttonsOf(block: DisplayBlock, { hasNote }: { hasNote: boolean }): ChoiceOption[] {
    const copy = copyOptions(block).filter(({ value }) => value === BLOCK_ACTION.duplicate);
    return [...copy, removeOption(block, { hasNote })];
  }

  return { optionsOf, buttonsOf };
}
