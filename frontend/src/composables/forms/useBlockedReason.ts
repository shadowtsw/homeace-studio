import { useTimeoutFn } from "@vueuse/core";
import {
  computed,
  ref,
  toValue,
  watch,
  type ComputedRef,
  type MaybeRefOrGetter,
  type Ref,
} from "vue";

/** How long the reason of a block that may end within a blink stays readable after the click. */
export const BRIEF_REASON_MS = 2_000;

/**
 * A button that cannot do its job right now and says why (0.17.0, Fund 19; the pattern of the save
 * footer). The button looks dimmed (`btn--dimmed`), carries `aria-disabled` instead of `disabled`
 * and the reason as its tooltip; a click shows the reason next to it (`MissingNote`) and does
 * nothing. The reason goes away by itself when the block ends.
 *
 * `briefBlockOf` is for a block that often ends right after the click (until HA has answered about a
 * state from before): the reason stays for a moment then, or the click would seem to do nothing.
 * It says whose block it is; another one takes the reason away at once.
 *
 * Template: `:class="{ 'btn--dimmed': blocked.isBlocked.value }"`,
 * `:aria-disabled="blocked.isBlocked.value || undefined"`, `:title="blocked.reason.value ?? …"`,
 * `@click="blocked.run(action)"` and `<MissingNote :labels="[]" :reason="blocked.shown.value" />`.
 */
export function useBlockedReason(
  reason: MaybeRefOrGetter<string | null | undefined>,
  { briefBlockOf }: { briefBlockOf?: MaybeRefOrGetter<string | undefined> } = {},
): {
  reason: ComputedRef<string | null>;
  isBlocked: ComputedRef<boolean>;
  /** The reason after a click while blocked, else null. A brief block's may outlast the block. */
  shown: ComputedRef<string | null>;
  isShown: Ref<boolean>;
  run: (action: () => unknown) => void;
  hide: () => void;
} {
  const now = computed(() => toValue(reason) || null);
  const isShown = ref(false);
  /** What a click was told last: still to be read when the block has ended meanwhile. */
  const told = ref<string | null>(null);
  const { isPending: isJustTold, start } = useTimeoutFn(
    () => {
      if (!now.value) isShown.value = false;
    },
    BRIEF_REASON_MS,
    { immediate: false },
  );

  watch(now, (next) => {
    if (next) told.value = next;
    else if (!isJustTold.value) isShown.value = false;
  });
  watch(
    () => toValue(briefBlockOf),
    () => (isShown.value = false),
  );

  /** Runs the action, or shows the reason when the button is blocked. */
  function run(action: () => unknown): void {
    if (now.value) {
      told.value = now.value;
      isShown.value = true;
      if (toValue(briefBlockOf) !== undefined) start();
      return;
    }
    isShown.value = false;
    action();
  }

  return {
    reason: now,
    isBlocked: computed(() => now.value !== null),
    shown: computed(() => (isShown.value ? (now.value ?? told.value) : null)),
    isShown,
    run,
    hide: () => {
      isShown.value = false;
    },
  };
}
