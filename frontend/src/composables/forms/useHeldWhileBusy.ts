import { computed, shallowRef, watch, type ComputedRef } from "vue";

export type UseHeldWhileBusyOptions<T> = {
  /** The value as it is right now. */
  live: () => T;
  isBusy: () => boolean;
};

/**
 * A value that stays as it was at the click while a save runs. Handy for a verdict like "gibt es
 * schon": HA reports our own new ID (and the list reloads) before the dialog closes, and that must
 * not turn our own save into a problem.
 */
export function useHeldWhileBusy<T>({
  live,
  isBusy,
}: UseHeldWhileBusyOptions<T>): ComputedRef<T> {
  const held = shallowRef<{ value: T } | null>(null);
  // Sync, so the value is taken before anything else changes in the same tick
  watch(
    isBusy,
    (busy) => {
      held.value = busy ? { value: live() } : null;
    },
    { flush: "sync" },
  );

  return computed(() => (held.value ? held.value.value : live()));
}
