import { useTimeoutFn } from "@vueuse/core";
import { computed, ref, watch, type ComputedRef } from "vue";
import { useI18n } from "vue-i18n";

import type { DetailKind } from "@/constants/detailCache";
import { useDetailCacheStore } from "@/stores/detailCacheStore";

/** HA mostly answers sooner: a line that comes and goes with every switch would only flicker. */
export const EARLIER_NOTE_DELAY_MS = 400;

export type EarlierNote = { text: string; isAway: boolean };

/**
 * The open entry or entity stands there from before and HA has not answered yet
 * (docs/features/detail-cache.md): what the page says about it, and why nothing can be saved until
 * then. It hangs only on that answer, never on what a device or HA shows right now.
 */
export function useReconciling({
  entityId,
  kinds,
}: {
  entityId: () => string;
  /** Only what this part of the page shows; everything of the entry without it. */
  kinds?: readonly DetailKind[];
}): {
  /** Why saving has to wait; null: it can. */
  saveBlock: ComputedRef<string | null>;
  /** For the quiet line in the footer: only about a state known to be old, or when HA is away. */
  note: ComputedRef<EarlierNote | null>;
} {
  const { t } = useI18n();
  const cache = useDetailCacheStore();
  const waiting = computed(() => cache.waitingOf(entityId(), kinds));

  const takesLong = ref(false);
  const { start, stop } = useTimeoutFn(() => (takesLong.value = true), EARLIER_NOTE_DELAY_MS, {
    immediate: false,
  });
  watch(
    () => (waiting.value?.isStale ? entityId() : null),
    (waitingId) => {
      takesLong.value = false;
      if (waitingId === null) stop();
      else start();
    },
    { immediate: true, flush: "sync" },
  );

  return {
    saveBlock: computed(() => {
      if (!waiting.value) return null;
      return t(waiting.value.hasFailed ? "save.earlier.blockedAway" : "save.earlier.blocked");
    }),
    note: computed(() => {
      if (waiting.value?.hasFailed) return { text: t("save.earlier.away"), isAway: true };
      return takesLong.value ? { text: t("save.earlier.checking"), isAway: false } : null;
    }),
  };
}
