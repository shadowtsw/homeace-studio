import {
  computed,
  ref,
  toValue,
  watch,
  type ComputedRef,
  type MaybeRefOrGetter,
  type Ref,
} from "vue";

/**
 * A button that cannot do its job right now and says why (0.17.0, Fund 19; the pattern of the save
 * footer). The button looks dimmed (`btn--dimmed`), carries `aria-disabled` instead of `disabled`
 * and the reason as its tooltip; a click shows the reason next to it (`MissingNote`) and does
 * nothing. The reason goes away by itself when the block ends.
 *
 * Template: `:class="{ 'btn--dimmed': blocked.isBlocked.value }"`,
 * `:aria-disabled="blocked.isBlocked.value || undefined"`, `:title="blocked.reason.value ?? …"`,
 * `@click="blocked.run(action)"` and `<MissingNote :labels="[]" :reason="blocked.shown.value" />`.
 */
export function useBlockedReason(reason: MaybeRefOrGetter<string | null | undefined>): {
  reason: ComputedRef<string | null>;
  isBlocked: ComputedRef<boolean>;
  /** The reason after a click while blocked, else null. */
  shown: ComputedRef<string | null>;
  isShown: Ref<boolean>;
  run: (action: () => unknown) => void;
  hide: () => void;
} {
  const now = computed(() => toValue(reason) || null);
  const isShown = ref(false);

  watch(now, (next) => {
    if (!next) isShown.value = false;
  });

  /** Runs the action, or shows the reason when the button is blocked. */
  function run(action: () => unknown): void {
    if (now.value) {
      isShown.value = true;
      return;
    }
    action();
  }

  return {
    reason: now,
    isBlocked: computed(() => now.value !== null),
    shown: computed(() => (isShown.value ? now.value : null)),
    isShown,
    run,
    hide: () => {
      isShown.value = false;
    },
  };
}
