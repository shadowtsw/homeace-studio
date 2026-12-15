import { useEventListener } from "@vueuse/core";
import { ref, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import { SIMPLE_KIND } from "@/core/blueprints/form/conditional";
import type { ChipEdit } from "@/types/editor";
import { NUMBER_DOMAINS, ON_OFF_DOMAINS } from "@/utils/blueprints/conditionalValues";

import { ROW_ACTION, type ConditionalDraft } from "./useConditionalDraft";

type ConditionalPopover = {
  key: number;
  edit: ChipEdit;
  anchor: HTMLElement;
  onPick: (value: string) => void;
};

type UseConditionalPopoverOptions = {
  draft: Ref<ConditionalDraft | null>;
  rowAction: (row: number, action: string) => void;
};

/**
 * The small window over "Je nachdem" (the flow editor's chip editor): the entity of a condition, or
 * the menu of a row. Escape with it open closes only it, before the dialog hears it.
 */
export function useConditionalPopover({ draft, rowAction }: UseConditionalPopoverOptions) {
  const { t } = useI18n();
  const popover = ref<ConditionalPopover | null>(null);
  let nextPopoverKey = 1;

  function openEntityPicker(row: number, at: number, anchor: HTMLElement): void {
    const condition = draft.value?.rows[row]?.conditions[at];
    if (!condition || !("entityId" in condition)) return;
    popover.value = {
      key: nextPopoverKey++,
      anchor,
      edit: {
        path: [],
        title: t(`blueprints.conditional.kinds.${condition.kind}`),
        editor: {
          type: "entity",
          domains: condition.kind === SIMPLE_KIND.onOff ? ON_OFF_DOMAINS : NUMBER_DOMAINS,
          isMultiple: false,
        },
        value: condition.entityId || undefined,
        isRemovable: false,
      },
      onPick: (entityId) => {
        const current = draft.value?.rows[row]?.conditions[at];
        if (current && "entityId" in current) {
          draft.value!.rows[row]!.conditions[at] = { ...current, entityId };
        }
      },
    };
  }

  /** The menu of a step in the flow editor: up, down (only where there is room), copy, delete. */
  function openRowMenu(row: number, anchor: HTMLElement): void {
    const count = draft.value?.rows.length ?? 0;
    popover.value = {
      key: nextPopoverKey++,
      anchor,
      edit: {
        path: [],
        title: t("blueprints.conditional.rowMenuTitle"),
        editor: {
          type: "choice",
          isMultiple: false,
          options: [
            ...(row > 0
              ? [{ value: ROW_ACTION.up, label: t("flow.block.up"), icon: "mdi-arrow-up" }]
              : []),
            ...(row < count - 1
              ? [{ value: ROW_ACTION.down, label: t("flow.block.down"), icon: "mdi-arrow-down" }]
              : []),
            {
              value: ROW_ACTION.duplicate,
              label: t("flow.block.duplicate"),
              icon: "mdi-content-copy",
            },
            {
              value: ROW_ACTION.remove,
              label: t("flow.block.remove"),
              icon: "mdi-delete-outline",
              isDanger: true,
            },
          ],
        },
        value: undefined,
        isRemovable: false,
      },
      onPick: (action) => rowAction(row, action),
    };
  }

  function onPopoverApply(value: unknown): void {
    const current = popover.value;
    popover.value = null;
    if (current && typeof value === "string") current.onPick(value);
  }

  // Escape with a menu open closes only the menu, before the dialog hears it (it listens on window)
  useEventListener(
    window,
    "keydown",
    (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !popover.value) return;
      event.stopImmediatePropagation();
      popover.value = null;
    },
    { capture: true },
  );

  return { popover, openEntityPicker, openRowMenu, onPopoverApply };
}
