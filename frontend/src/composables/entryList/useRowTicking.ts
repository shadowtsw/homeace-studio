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

/** A key held down repeats itself: ticking would switch to and fro. */
const isHeldKey = (event: MouseEvent | KeyboardEvent): boolean => "repeat" in event && event.repeat;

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
    if (!isTickClick(event)) open();
    else if (!isHeldKey(event)) check(event);
  }

  /** On a row that is a button: a held Enter must not send click after click (Fund 155). */
  function holdKey(event: KeyboardEvent): void {
    if (event.repeat && isTickClick(event)) event.preventDefault();
  }

  return { checkBlocked, check, clickRow, holdKey };
}
