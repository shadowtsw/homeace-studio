import { useBlockedReason } from "@/composables/forms/useBlockedReason";
import { isTickClick } from "@/utils/entries/rowClick";

export type UseRowTickingOptions = {
  /** Why the row cannot be ticked right now; null while it can. */
  reason: () => string | null;
  /** The row is ticked or unticked; `withShift` ticks a range. */
  tick: (withShift: boolean) => void;
  /** A plain click: the details open. */
  open: () => void;
};

/** What a click on a list row and on its tick box does, the same for entries and entities. */
export function useRowTicking({ reason, tick, open }: UseRowTickingOptions) {
  /** The tick box while it cannot tick: dimmed, a click says why in the row (Fund 19). */
  const checkBlocked = useBlockedReason(reason);

  function check(event: MouseEvent | KeyboardEvent): void {
    if (checkBlocked.isBlocked.value) event.preventDefault();
    checkBlocked.run(() => tick(event.shiftKey));
  }

  /** On the row: opens it, with Strg, ⌘ or Shift ticks it instead. */
  function clickRow(event: MouseEvent | KeyboardEvent): void {
    if (isTickClick(event)) check(event);
    else open();
  }

  return { checkBlocked, check, clickRow };
}
