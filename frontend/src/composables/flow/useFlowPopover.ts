import { ref, watch, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import { useFlowTexts } from "@/composables/texts/useFlowTexts";
import type {
  AddTarget,
  BlockType,
  ChipEdit,
  ChoiceOption,
  ConfigPath,
  DisplayBlock,
  EditorCatalog,
  FlowChange,
} from "@/types/editor";
import { blockTypes, newBlock } from "@/utils/flow/blockTypes";

/**
 * The open popover. Without `onPick` it edits the value at `edit.path`; menus (block menu, type
 * picker, "+ Option") set `onPick` to handle the choice themselves. `key` remounts the popover
 * for every new opening.
 */
export type OpenEdit = {
  key: number;
  edit: ChipEdit;
  anchor: HTMLElement;
  onPick?: (value: string) => void;
};

export type OpenMenuOptions = {
  title: string;
  /**
   * The lines; a function keeps them up to date while the menu is open (values that come live,
   * 0.17.0, Fund 18).
   */
  options: ChoiceOption[] | (() => ChoiceOption[]);
  anchor: HTMLElement;
  /** Gets the value of the chosen option. */
  onPick: (value: string) => void;
};

/** Block menu actions, as the values of its choice list. */
const BLOCK_ACTION = {
  up: "up",
  down: "down",
  moveTo: "moveTo",
  describe: "describe",
  duplicate: "duplicate",
  toggle: "toggle",
  remove: "remove",
} as const;

/**
 * More lines a page puts into the block menu and the type picker (an own blueprint: "Zum Platz für
 * eigene Schritte machen", 0.17-Fund 15). Their values start with `x:`; a pick goes back to the
 * page with the anchor, so it can ask the next question at the same place.
 */
export type BlockExtras = {
  /** Lines of the block menu, after "Nach oben / Nach unten". */
  options: (block: DisplayBlock) => ChoiceOption[];
  pick: (pick: { block: DisplayBlock; value: string; anchor: HTMLElement }) => void;
  /** Lines at the top of the type picker of a list. */
  addOptions: (target: AddTarget) => ChoiceOption[];
  addPick: (pick: { target: AddTarget; value: string; anchor: HTMLElement }) => void;
};

/** The start of every value of `BlockExtras`. */
export const EXTRA_PREFIX = "x:";

type UseFlowPopoverOptions = {
  catalog: Ref<EditorCatalog | null>;
  isTechnicalDetailsVisible: Ref<boolean>;
  /** Sends one change to the flow; only the draft changes, not HA. */
  onChange: (change: FlowChange) => void;
  /** A line under "Löschen" of a block (an own blueprint: what leaves the recipe with it). */
  removeNote?: Ref<((part: { id: string }) => string | null) | undefined>;
  /** "Beschreibung" was chosen: the block's head turns into a field (0.17.0, Fund 17). */
  onDescribe?: (block: DisplayBlock) => void;
  /**
   * "Verschieben nach …" was chosen (0.17.0, Fund 14, F1): the lists the block can go to, in a
   * second menu at the same place.
   */
  onMoveTo?: (options: { block: DisplayBlock; anchor: HTMLElement }) => void;
  extras?: Ref<BlockExtras | undefined>;
};

/**
 * The one popover of the flow view: the value editor of a chip, and the menus (block menu, block
 * types, "+ Option") that are a list to pick from.
 */
export function useFlowPopover({
  catalog,
  isTechnicalDetailsVisible,
  onChange,
  removeNote,
  onDescribe,
  onMoveTo,
  extras,
}: UseFlowPopoverOptions) {
  const { t, te } = useI18n();
  const flowTexts = useFlowTexts();
  const openEdit = ref<OpenEdit | null>(null);
  let nextKey = 1;

  function openEditor({ edit, anchor }: { edit: ChipEdit; anchor: HTMLElement }): void {
    openEdit.value = { key: nextKey++, edit, anchor };
  }

  /** A popover that is just a list to pick from; `onPick` gets the value of the chosen option. */
  function openMenu({ title, options, anchor, onPick }: OpenMenuOptions): void {
    const menuOf = (lines: ChoiceOption[]): ChipEdit => ({
      path: [],
      title,
      editor: { type: "choice", options: lines, isMultiple: false },
      value: undefined,
      isRemovable: false,
    });
    const key = nextKey++;
    const isLive = typeof options === "function";

    const first = isLive ? options() : options;
    openEdit.value = { key, edit: menuOf(first), anchor, onPick };
    if (!isLive) return;

    // New lines go into the same menu; it stops once another one opens or it closes. Only the
    // lines are watched, and the menu is replaced only when they really differ: replacing it
    // must not run the watch again (the production build has no limit for such a loop).
    let shown = JSON.stringify(first);
    const stopLines = watch(options, (lines) => {
      const open = openEdit.value;
      const signature = JSON.stringify(lines);
      if (!open || open.key !== key || signature === shown) return;
      shown = signature;
      openEdit.value = { ...open, edit: menuOf(lines) };
    });
    const stopKey = watch(
      () => openEdit.value?.key,
      (openKey) => {
        if (openKey === key) return;
        stopLines();
        stopKey();
      },
    );
  }

  /** "+ Option": pick a field, then its editor opens at the same place. */
  function openAddMenu({ fields, anchor }: { fields: ChipEdit[]; anchor: HTMLElement }): void {
    const options = fields.map((field, index) => ({ value: String(index), label: field.title }));

    openMenu({
      title: t("flow.edit.add"),
      options,
      anchor,
      onPick: (value) => {
        const field = fields[Number(value)];
        if (field) openEditor({ edit: field, anchor });
      },
    });
  }

  function openBlockMenu({ block, anchor }: { block: DisplayBlock; anchor: HTMLElement }): void {
    // Moving up or down only where there is room
    const { listPath, index, count } = block.position;
    const canMoveUp = index > 0;
    const canMoveDown = index < count - 1;
    const upOptions = canMoveUp
      ? [{ value: BLOCK_ACTION.up, label: t("flow.block.up"), icon: "mdi-arrow-up" }]
      : [];
    const downOptions = canMoveDown
      ? [{ value: BLOCK_ACTION.down, label: t("flow.block.down"), icon: "mdi-arrow-down" }]
      : [];
    // Into another list without dragging (phones, keyboard)
    const moveToOptions = onMoveTo
      ? [
          {
            value: BLOCK_ACTION.moveTo,
            label: t("flow.block.moveTo"),
            icon: "mdi-file-move-outline",
          },
        ]
      : [];

    // A list of triggers HA takes only as it is
    const toggleOptions = block.isAlwaysOn
      ? []
      : [
          {
            value: BLOCK_ACTION.toggle,
            label: block.isDisabled ? t("flow.block.enable") : t("flow.block.disable"),
            icon: block.isDisabled ? "mdi-play-circle-outline" : "mdi-pause-circle-outline",
          },
        ];

    // HA's own words for the block (its "Umbenennen"); not where HA takes no alias, nor on a place for own
    // steps (an alias there would make it a plain sequence)
    const describeOptions =
      onDescribe && !block.isWithoutDescription && !block.slot
        ? [
            {
              value: BLOCK_ACTION.describe,
              label: block.description ? t("flow.block.describeChange") : t("flow.block.describe"),
              icon: "mdi-text-short",
              sub: block.description
                ? t("flow.block.describeNow", { text: block.description })
                : t("flow.block.describeHint"),
              isSubPlain: true,
            },
          ]
        : [];

    // A blueprint's place for own steps is neither copied nor switched off
    const copyOptions = block.slot
      ? []
      : [
          {
            value: BLOCK_ACTION.duplicate,
            label: t("flow.block.duplicate"),
            icon: "mdi-content-copy",
          },
          ...toggleOptions,
        ];

    // The full menu
    const options: ChoiceOption[] = [
      ...upOptions,
      ...downOptions,
      ...moveToOptions,
      ...describeOptions,
      ...(extras?.value?.options(block) ?? []),
      ...copyOptions,
      {
        value: BLOCK_ACTION.remove,
        label: t("flow.block.remove"),
        icon: "mdi-delete-outline",
        isDanger: true,
        ...(removeNote?.value?.(block)
          ? { sub: removeNote.value(block) ?? "", isSubPlain: true }
          : {}),
      },
    ];

    openMenu({
      title: t("flow.block.menu"),
      options,
      anchor,
      onPick: (value) => {
        if (value === BLOCK_ACTION.describe) {
          close();
          onDescribe?.(block);
          return;
        }
        if (value === BLOCK_ACTION.moveTo) {
          onMoveTo?.({ block, anchor });
          return;
        }
        if (value.startsWith(EXTRA_PREFIX)) extras?.value?.pick({ block, value, anchor });
        else closeAndEmit(blockChange({ action: value, listPath, index }));
      },
    });
  }

  /** Hand-made types first, then everything HA describes; the search field finds the rest. */
  function openTypePicker({ target, anchor }: { target: AddTarget; anchor: HTMLElement }): void {
    // The types, and how often each label occurs
    const types = blockTypes({
      section: target.section,
      catalog: catalog.value,
      titles: flowTexts.value.titles,
    });
    const labelCount = new Map<string, number>();
    for (const type of types) labelCount.set(type.label, (labelCount.get(type.label) ?? 0) + 1);

    // "Einschalten" exists for lights, switches and scripts alike; the kind tells them apart.
    const kindOf = (key: string): string | undefined => {
      const domain = key.split(".")[0] ?? "";
      return te(`picker.kinds.${domain}`) ? t(`picker.kinds.${domain}`) : undefined;
    };
    const subOf = (type: BlockType): string | undefined => {
      if (isTechnicalDetailsVisible.value) return type.key;
      const isAmbiguous = (labelCount.get(type.label) ?? 0) > 1;

      return isAmbiguous ? kindOf(type.key) : undefined;
    };
    const options = types.map((type, index) => ({
      value: String(index),
      label: type.label,
      icon: type.icon,
      sub: subOf(type),
    }));

    // The chosen type goes to the end of the list
    openMenu({
      title: t(`flow.addTitle.${target.section}`),
      options: [...(extras?.value?.addOptions(target) ?? []), ...options],
      anchor,
      onPick: (value) => {
        if (value.startsWith(EXTRA_PREFIX)) {
          extras?.value?.addPick({ target, value, anchor });
          return;
        }
        const type = types[Number(value)];
        if (!type) return;

        closeAndEmit({
          type: "insert",
          listPath: target.listPath,
          item: newBlock({ section: target.section, type, catalog: catalog.value }),
        });
      },
    });
  }

  function closeAndEmit(change: FlowChange | null): void {
    openEdit.value = null;
    if (change) onChange(change);
  }

  function close(): void {
    openEdit.value = null;
  }

  /**
   * The popover's value: a menu handles it itself, an editor sets it at its path, or at another one
   * when the value is given in another way now.
   */
  function apply({ value, path }: { value: unknown; path?: ConfigPath }): void {
    const current = openEdit.value;

    if (!current) return;

    if (current.onPick) {
      current.onPick(String(value));
      return;
    }

    const { edit } = current;
    const place = path ?? edit.path;
    closeAndEmit({ type: "set", path: place, value: edit.wrap ? edit.wrap(value) : value });
    // "nicht zu" instead of "zu": HA takes only one of them. A new value around the old place (a time
    // instead of a helper with an offset) has replaced it already
    const isReplaced = place.every((part, index) => part === edit.path[index]);
    if (!isReplaced) onChange({ type: "set", path: edit.path, value: undefined });
  }

  /** "All lights in the living room": the target gets the area, its entity list goes. */
  function applyArea({ areaPath, areaId }: { areaPath: ConfigPath; areaId: string }): void {
    const current = openEdit.value;

    if (!current) return;

    closeAndEmit({ type: "set", path: areaPath, value: areaId });
    onChange({ type: "set", path: current.edit.path, value: undefined });
  }

  return {
    openEdit,
    openEditor,
    openMenu,
    openAddMenu,
    openBlockMenu,
    openTypePicker,
    closeAndEmit,
    close,
    apply,
    applyArea,
  };
}

/** The change a block menu action stands for; null for an unknown action. */
function blockChange({
  action,
  listPath,
  index,
}: {
  action: string;
  listPath: ConfigPath;
  index: number;
}): FlowChange | null {
  switch (action) {
    case BLOCK_ACTION.up:
      return { type: "move", listPath, from: index, to: index - 1 };
    case BLOCK_ACTION.down:
      return { type: "move", listPath, from: index, to: index + 1 };
    case BLOCK_ACTION.duplicate:
      return { type: "duplicate", listPath, index };
    case BLOCK_ACTION.toggle:
      return { type: "toggle", listPath, index };
    case BLOCK_ACTION.remove:
      return { type: "remove", listPath, index };
    default:
      return null;
  }
}
